const test = require("node:test");
const assert = require("node:assert/strict");

const {
  computeTariffAmount,
  assertInvoiceTransition,
  assertSettlementTransition,
  deriveInvoiceStatus,
  INVOICE_TRANSITIONS,
  SETTLEMENT_TRANSITIONS,
} = require("../dist/billing/billing-state");

function assertHttpError(fn, status, code) {
  assert.throws(fn, (error) => {
    const response = typeof error.getResponse === "function" ? error.getResponse() : null;
    return error.getStatus?.() === status && response?.code === code;
  });
}

test("tariff calculation reproduces the documented issuance fee", () => {
  const tariff = {
    calculation: "PERCENTAGE_WITH_MIN",
    ratePercent: 0.05,
    minAmount: 250,
  };
  assert.equal(computeTariffAmount(tariff, 10_000), 250);
  assert.equal(computeTariffAmount(tariff, 1_000_000), 500);
  assert.equal(computeTariffAmount({ calculation: "FLAT", flatAmount: 125 }, 5000), 125);
  assert.equal(
    computeTariffAmount(
      { calculation: "PERCENTAGE_WITH_MIN_MAX", ratePercent: 1, minAmount: 10, maxAmount: 200 },
      50000,
    ),
    200,
  );
  assertHttpError(
    () => computeTariffAmount(tariff, 0),
    400,
    "INVALID_FEE_BASE",
  );
});

test("invoice lifecycle cannot jump from draft to paid", () => {
  assert.doesNotThrow(() => assertInvoiceTransition("DRAFT", "ISSUED"));
  assert.doesNotThrow(() => assertInvoiceTransition("ISSUED", "PARTIALLY_PAID"));
  assert.doesNotThrow(() => assertInvoiceTransition("PARTIALLY_PAID", "PAID"));
  assert.doesNotThrow(() => assertInvoiceTransition("ISSUED", "VOID"));
  assertHttpError(
    () => assertInvoiceTransition("DRAFT", "PAID"),
    409,
    "INVALID_INVOICE_TRANSITION",
  );
  assertHttpError(
    () => assertInvoiceTransition("PAID", "ISSUED"),
    409,
    "INVALID_INVOICE_TRANSITION",
  );
});

test("settlement requires verification before it can be settled or reversed", () => {
  assert.doesNotThrow(() => assertSettlementTransition("RECORDED", "VERIFIED"));
  assert.doesNotThrow(() => assertSettlementTransition("VERIFIED", "SETTLED"));
  assert.doesNotThrow(() => assertSettlementTransition("SETTLED", "REVERSED"));
  assert.doesNotThrow(() => assertSettlementTransition("RECORDED", "REJECTED"));
  assertHttpError(
    () => assertSettlementTransition("RECORDED", "SETTLED"),
    409,
    "INVALID_SETTLEMENT_TRANSITION",
  );
  assertHttpError(
    () => assertSettlementTransition("REJECTED", "VERIFIED"),
    409,
    "INVALID_SETTLEMENT_TRANSITION",
  );
});

test("invoice status is derived from persisted totals", () => {
  assert.equal(deriveInvoiceStatus(1000, 0), "ISSUED");
  assert.equal(deriveInvoiceStatus(1000, 400), "PARTIALLY_PAID");
  assert.equal(deriveInvoiceStatus(1000, 1000), "PAID");
});

test("invoice and settlement state machines have no undeclared targets", () => {
  const invoiceStates = new Set(Object.keys(INVOICE_TRANSITIONS));
  for (const targets of Object.values(INVOICE_TRANSITIONS)) {
    for (const target of targets) assert.ok(invoiceStates.has(target));
  }
  const settlementStates = new Set(Object.keys(SETTLEMENT_TRANSITIONS));
  for (const targets of Object.values(SETTLEMENT_TRANSITIONS)) {
    for (const target of targets) assert.ok(settlementStates.has(target));
  }
});
