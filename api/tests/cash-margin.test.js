const test = require("node:test");
const assert = require("node:assert/strict");

const {
  computeMarginAmount,
  assertCashMarginTransition,
  assertSeparationOfDuties,
  assertReleaseAllowed,
  maskAccountNumber,
} = require("../dist/banks/cash-margin-state");
const {
  SandboxBankAdapter,
  UnavailableBankAdapter,
  resolveBankAdapter,
} = require("../dist/banks/bank-adapter");

function assertHttpError(fn, status, code) {
  assert.throws(fn, (error) => {
    const response = typeof error.getResponse === "function" ? error.getResponse() : null;
    return error.getStatus?.() === status && response?.code === code;
  });
}

test("computeMarginAmount derives a percentage and rounds to cents", () => {
  assert.equal(computeMarginAmount(50000, 10), 5000);
  assert.equal(computeMarginAmount(8750000, 10), 875000);
  assert.equal(computeMarginAmount(1000, 12.345), 123.45);
});

test("computeMarginAmount accepts an explicit amount and rejects invalid input", () => {
  assert.equal(computeMarginAmount(50000, null, 25000), 25000);
  assertHttpError(() => computeMarginAmount(50000, null, 60000), 400, "MARGIN_EXCEEDS_GUARANTEE");
  assertHttpError(() => computeMarginAmount(50000), 400, "MARGIN_REQUIRED");
  assertHttpError(() => computeMarginAmount(0, 10), 400, "INVALID_GUARANTEE_AMOUNT");
  assertHttpError(() => computeMarginAmount(50000, 150), 400, "INVALID_MARGIN_PERCENTAGE");
});

test("cash-margin transactions cannot skip authorization or adapter confirmation", () => {
  assert.doesNotThrow(() => assertCashMarginTransition("INITIATED", "PENDING_APPROVAL"));
  assert.doesNotThrow(() => assertCashMarginTransition("PENDING_APPROVAL", "APPROVED"));
  assert.doesNotThrow(() => assertCashMarginTransition("APPROVED", "PROCESSING"));
  assert.doesNotThrow(() => assertCashMarginTransition("PROCESSING", "SUCCESS"));
  assertHttpError(
    () => assertCashMarginTransition("INITIATED", "SUCCESS"),
    409,
    "INVALID_CASH_MARGIN_TRANSITION",
  );
  assertHttpError(
    () => assertCashMarginTransition("PENDING_APPROVAL", "SUCCESS"),
    409,
    "INVALID_CASH_MARGIN_TRANSITION",
  );
  assertHttpError(
    () => assertCashMarginTransition("REJECTED", "APPROVED"),
    409,
    "INVALID_CASH_MARGIN_TRANSITION",
  );
});

test("maker and approver must be different actors", () => {
  assert.doesNotThrow(() => assertSeparationOfDuties("user-a", "user-b"));
  assertHttpError(
    () => assertSeparationOfDuties("user-a", "user-a"),
    403,
    "SEPARATION_OF_DUTIES_VIOLATION",
  );
});

test("release is blocked by legal hold, claims, disputes, or an active guarantee", () => {
  assert.doesNotThrow(() =>
    assertReleaseAllowed({
      guaranteeStatus: "EXPIRED",
      activeClaims: 0,
      openDisputes: 0,
      legalHold: false,
    }),
  );
  assertHttpError(
    () =>
      assertReleaseAllowed({
        guaranteeStatus: "EXPIRED",
        activeClaims: 0,
        openDisputes: 0,
        legalHold: true,
      }),
    409,
    "LEGAL_HOLD_ACTIVE",
  );
  assertHttpError(
    () =>
      assertReleaseAllowed({
        guaranteeStatus: "EXPIRED",
        activeClaims: 1,
        openDisputes: 0,
        legalHold: false,
      }),
    409,
    "ACTIVE_CLAIM_EXISTS",
  );
  assertHttpError(
    () =>
      assertReleaseAllowed({
        guaranteeStatus: "EXPIRED",
        activeClaims: 0,
        openDisputes: 1,
        legalHold: false,
      }),
    409,
    "OPEN_DISPUTE_EXISTS",
  );
  assertHttpError(
    () =>
      assertReleaseAllowed({
        guaranteeStatus: "ACTIVE",
        activeClaims: 0,
        openDisputes: 0,
        legalHold: false,
      }),
    409,
    "GUARANTEE_NOT_RELEASABLE",
  );
});

test("account numbers are always masked", () => {
  assert.equal(maskAccountNumber("1000123456789"), "*********6789");
  assert.equal(maskAccountNumber("1234"), "****");
  assert.equal(maskAccountNumber(""), "****");
});

test("sandbox adapter verifies active, blocked, and closed accounts deterministically", async () => {
  const adapter = new SandboxBankAdapter();
  const active = await adapter.verifyAccount({
    accountNumber: "1000123456789",
    accountHolderName: "ABC Construction PLC",
    customerTin: "0030003003",
  });
  assert.equal(active.status, "VERIFIED");
  assert.equal(active.accountStatus, "ACTIVE");

  const blocked = await adapter.verifyAccount({ accountNumber: "100012341111" });
  assert.equal(blocked.accountStatus, "BLOCKED");

  const closed = await adapter.verifyAccount({ accountNumber: "100012340000" });
  assert.equal(closed.status, "FAILED");
  assert.equal(closed.accountStatus, "CLOSED");

  const mismatch = await adapter.verifyAccount({
    accountNumber: "1000123456789",
    accountHolderName: "Mismatch Holder",
  });
  assert.equal(mismatch.status, "FAILED");
  assert.equal(mismatch.ownershipMatch, false);
});

test("sandbox adapter reports balances and refuses invalid executions", async () => {
  const adapter = new SandboxBankAdapter();
  const balance = await adapter.getBalance({ accountNumber: "1000123456789", currency: "ETB" });
  assert.equal(balance.status, "SUCCESS");
  assert.ok(balance.ledgerBalance > 0);
  assert.ok(balance.availableBalance <= balance.ledgerBalance);

  const closed = await adapter.executeTransaction({
    action: "TRANSFER",
    amount: 1000,
    currency: "ETB",
    sourceAccountNumber: "100012340000",
    idempotencyKey: "k1",
  });
  assert.equal(closed.status, "FAILED");

  const excessive = await adapter.executeTransaction({
    action: "TRANSFER",
    amount: 999999999,
    currency: "ETB",
    sourceAccountNumber: "1000123456789",
    idempotencyKey: "k2",
  });
  assert.equal(excessive.status, "FAILED");

  const ok = await adapter.executeTransaction({
    action: "HOLD",
    amount: 1000,
    currency: "ETB",
    sourceAccountNumber: "1000123456789",
    idempotencyKey: "k3",
  });
  assert.equal(ok.status, "SUCCESS");
  assert.match(ok.bankReference, /^SBX-HOLD-/);
});

test("production without an approved adapter fails closed", async () => {
  const previous = process.env.BANK_INTEGRATION_MODE;
  process.env.BANK_INTEGRATION_MODE = "PRODUCTION";
  try {
    const adapter = resolveBankAdapter();
    assert.equal(adapter.info.environment, "UNAVAILABLE");
    await assert.rejects(
      () => adapter.verifyAccount({ accountNumber: "1000123456789" }),
      (error) => {
        const response = typeof error.getResponse === "function" ? error.getResponse() : null;
        return error.getStatus?.() === 503 && response?.code === "BANK_INTEGRATION_UNAVAILABLE";
      },
    );
  } finally {
    if (previous === undefined) delete process.env.BANK_INTEGRATION_MODE;
    else process.env.BANK_INTEGRATION_MODE = previous;
  }
});

test("unavailable adapter never fabricates a successful transaction", async () => {
  const adapter = new UnavailableBankAdapter();
  await assert.rejects(
    () =>
      adapter.executeTransaction({
        action: "TRANSFER",
        amount: 1000,
        currency: "ETB",
        sourceAccountNumber: "1000123456789",
        idempotencyKey: "k4",
      }),
    (error) => {
      const response = typeof error.getResponse === "function" ? error.getResponse() : null;
      return error.getStatus?.() === 503 && response?.code === "BANK_INTEGRATION_UNAVAILABLE";
    },
  );
});
