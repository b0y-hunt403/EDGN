const test = require("node:test");
const assert = require("node:assert/strict");

const {
  LEGAL_HOLD_TRANSITIONS,
  assertLegalHoldTransition,
  assertLegalHoldApprovalSeparation,
  assertLegalHoldReleaseSeparation,
  validateLegalHoldDates,
  assertEvidenceCategory,
  assertEvidenceVoidAllowed,
  assertDisputeTransition,
  assertCourtReferralAllowed,
  maskAccountNumber,
} = require("../dist/legal/legal-state");
const {
  SUPPORT_TICKET_TRANSITIONS,
  assertSupportTransition,
  deriveSupportPriority,
} = require("../dist/support/support-state");
const {
  TARIFF_TRANSITIONS,
  REFUND_TRANSITIONS,
  assertTariffTransition,
  assertRefundTransition,
} = require("../dist/billing/billing-state");
const { ROLE_DEFINITIONS, permissionsForRole } = require("../dist/common/permissions");

function assertHttpError(fn, status, code) {
  assert.throws(fn, (error) => {
    const response = typeof error.getResponse === "function" ? error.getResponse() : null;
    return error.getStatus?.() === status && response?.code === code;
  });
}

test("legal hold lifecycle enforces approval and release transitions", () => {
  assert.doesNotThrow(() => assertLegalHoldTransition("DRAFT", "PENDING_APPROVAL"));
  assert.doesNotThrow(() => assertLegalHoldTransition("PENDING_APPROVAL", "ACTIVE"));
  assert.doesNotThrow(() => assertLegalHoldTransition("ACTIVE", "UNDER_REVIEW"));
  assert.doesNotThrow(() => assertLegalHoldTransition("ACTIVE", "RELEASE_REQUESTED"));
  assert.doesNotThrow(() => assertLegalHoldTransition("RELEASE_REQUESTED", "RELEASED"));
  assertHttpError(
    () => assertLegalHoldTransition("DRAFT", "ACTIVE"),
    409,
    "INVALID_LEGAL_HOLD_TRANSITION",
  );
  assertHttpError(
    () => assertLegalHoldTransition("ACTIVE", "RELEASED"),
    409,
    "INVALID_LEGAL_HOLD_TRANSITION",
  );
  assertHttpError(
    () => assertLegalHoldTransition("RELEASED", "ACTIVE"),
    409,
    "INVALID_LEGAL_HOLD_TRANSITION",
  );

  const declared = new Set(Object.keys(LEGAL_HOLD_TRANSITIONS));
  for (const targets of Object.values(LEGAL_HOLD_TRANSITIONS)) {
    for (const target of targets) assert.ok(declared.has(target));
  }
});

test("legal hold enforces separation of duties on approval and release", () => {
  assert.doesNotThrow(() =>
    assertLegalHoldApprovalSeparation({ requestedByUserId: "u1", approverUserId: "u2" }),
  );
  assertHttpError(
    () => assertLegalHoldApprovalSeparation({ requestedByUserId: "u1", approverUserId: "u1" }),
    403,
    "SEPARATION_OF_DUTIES_VIOLATION",
  );

  assert.doesNotThrow(() =>
    assertLegalHoldReleaseSeparation({ requestedByUserId: "u1", releasedByUserId: "u2" }),
  );
  assertHttpError(
    () => assertLegalHoldReleaseSeparation({ requestedByUserId: "u1", releasedByUserId: "u1" }),
    403,
    "SEPARATION_OF_DUTIES_VIOLATION",
  );
});

test("legal hold validates dates and evidence void/category rules", () => {
  assert.doesNotThrow(() =>
    validateLegalHoldDates({
      effectiveDate: "2026-12-01",
      reviewDate: "2026-12-15",
      expiryDate: "2027-01-01",
    }),
  );
  assertHttpError(
    () => validateLegalHoldDates({ effectiveDate: "2026-12-10", reviewDate: "2026-12-01" }),
    400,
    "INVALID_REVIEW_DATE",
  );
  assertHttpError(
    () => validateLegalHoldDates({ effectiveDate: "2026-12-10", expiryDate: "2026-12-05" }),
    400,
    "INVALID_EXPIRY_DATE",
  );

  assert.equal(assertEvidenceCategory("court filing"), "COURT_FILING");
  assertHttpError(() => assertEvidenceCategory("UNKNOWN_CAT"), 400, "INVALID_EVIDENCE_CATEGORY");

  assert.doesNotThrow(() =>
    assertEvidenceVoidAllowed({ activeLegalHold: false, status: "ACTIVE" }),
  );
  assertHttpError(
    () => assertEvidenceVoidAllowed({ activeLegalHold: true, status: "ACTIVE" }),
    409,
    "LEGAL_HOLD_ACTIVE",
  );
  assertHttpError(
    () => assertEvidenceVoidAllowed({ activeLegalHold: false, status: "VOID" }),
    409,
    "EVIDENCE_NOT_ACTIVE",
  );
  assert.equal(maskAccountNumber("1000123456789"), "*********6789");
});

test("dispute transitions and court referral guard work properly", () => {
  assert.doesNotThrow(() => assertDisputeTransition("OPEN", "UNDER_REVIEW"));
  assert.doesNotThrow(() => assertDisputeTransition("UNDER_REVIEW", "ESCALATED"));
  assert.doesNotThrow(() => assertDisputeTransition("ESCALATED", "COURT_REFERRED"));
  assertHttpError(
    () => assertDisputeTransition("OPEN", "COURT_REFERRED"),
    409,
    "INVALID_DISPUTE_TRANSITION",
  );

  assert.doesNotThrow(() => assertCourtReferralAllowed({ currentStatus: "ESCALATED", judicialCaseId: null }));
  assertHttpError(
    () => assertCourtReferralAllowed({ currentStatus: "OPEN", judicialCaseId: null }),
    409,
    "DISPUTE_NOT_REFERRABLE",
  );
  assertHttpError(
    () => assertCourtReferralAllowed({ currentStatus: "ESCALATED", judicialCaseId: "case-1" }),
    409,
    "DISPUTE_ALREADY_REFERRED",
  );
});

test("support ticket lifecycle and priority derivation enforce valid transitions", () => {
  assert.doesNotThrow(() => assertSupportTransition("OPEN", "ASSIGNED"));
  assert.doesNotThrow(() => assertSupportTransition("ASSIGNED", "IN_PROGRESS"));
  assert.doesNotThrow(() => assertSupportTransition("IN_PROGRESS", "ESCALATED"));
  assert.doesNotThrow(() => assertSupportTransition("ESCALATED", "RESOLVED"));
  assert.doesNotThrow(() => assertSupportTransition("RESOLVED", "CLOSED"));
  assertHttpError(
    () => assertSupportTransition("CLOSED", "IN_PROGRESS"),
    409,
    "INVALID_SUPPORT_TRANSITION",
  );

  assert.equal(deriveSupportPriority("INCIDENT"), "URGENT");
  assert.equal(deriveSupportPriority("ACCOUNT_ACCESS"), "HIGH");
  assert.equal(deriveSupportPriority("ONBOARDING"), "NORMAL");

  const declared = new Set(Object.keys(SUPPORT_TICKET_TRANSITIONS));
  for (const targets of Object.values(SUPPORT_TICKET_TRANSITIONS)) {
    for (const target of targets) assert.ok(declared.has(target));
  }
});

test("tariff and refund lifecycles require approval before activation or processing", () => {
  assert.doesNotThrow(() => assertTariffTransition("DRAFT", "PENDING_APPROVAL"));
  assert.doesNotThrow(() => assertTariffTransition("PENDING_APPROVAL", "ACTIVE"));
  assert.doesNotThrow(() => assertTariffTransition("ACTIVE", "RETIRED"));
  assertHttpError(
    () => assertTariffTransition("DRAFT", "ACTIVE"),
    409,
    "INVALID_TARIFF_TRANSITION",
  );

  assert.doesNotThrow(() => assertRefundTransition("PENDING_APPROVAL", "PROCESSED"));
  assertHttpError(
    () => assertRefundTransition("PROCESSED", "REJECTED"),
    409,
    "INVALID_REFUND_TRANSITION",
  );

  const tariffStates = new Set(Object.keys(TARIFF_TRANSITIONS));
  for (const targets of Object.values(TARIFF_TRANSITIONS)) {
    for (const target of targets) assert.ok(tariffStates.has(target));
  }
  const refundStates = new Set(Object.keys(REFUND_TRANSITIONS));
  for (const targets of Object.values(REFUND_TRANSITIONS)) {
    for (const target of targets) assert.ok(refundStates.has(target));
  }
});

test("SUPPORT and SYSTEM_FINANCE_MANAGER roles preserve strict security boundaries", () => {
  assert.equal(ROLE_DEFINITIONS.SUPPORT.scopeType, "PLATFORM");
  const supportPerms = new Set(permissionsForRole("SUPPORT"));
  assert.ok(supportPerms.has("support:read"));
  assert.ok(supportPerms.has("support:assign"));
  assert.ok(!supportPerms.has("guarantee:issue"));
  assert.ok(!supportPerms.has("claim:decide"));
  assert.ok(!supportPerms.has("tariff:manage"));
  assert.ok(!supportPerms.has("refund:manage"));
  assert.ok(!supportPerms.has("signature:sign"));
  assert.ok(!supportPerms.has("cashmargin:approve"));

  assert.equal(ROLE_DEFINITIONS.SYSTEM_FINANCE_MANAGER.scopeType, "PLATFORM");
  const financePerms = new Set(permissionsForRole("SYSTEM_FINANCE_MANAGER"));
  assert.ok(financePerms.has("billing:manage"));
  assert.ok(financePerms.has("tariff:manage"));
  assert.ok(financePerms.has("refund:manage"));
  assert.ok(financePerms.has("settlement:manage"));
  assert.ok(!financePerms.has("guarantee:issue"));
  assert.ok(!financePerms.has("application:approver_approve"));
  assert.ok(!financePerms.has("claim:decide"));
  assert.ok(!financePerms.has("cashmargin:approve"));
  assert.ok(!financePerms.has("signature:sign"));
});
