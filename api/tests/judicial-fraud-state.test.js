const test = require("node:test");
const assert = require("node:assert/strict");

const {
  JUDICIAL_CASE_TRANSITIONS,
  assertJudicialTransition,
} = require("../dist/legal/judicial-state");
const {
  FRAUD_ALERT_TRANSITIONS,
  assertFraudAlertTransition,
  isFraudClosingStatus,
} = require("../dist/fraud/fraud-state");
const { ROLE_DEFINITIONS, permissionsForRole } = require("../dist/common/permissions");

function assertHttpError(fn, status, code) {
  assert.throws(fn, (error) => {
    const response = typeof error.getResponse === "function" ? error.getResponse() : null;
    return error.getStatus?.() === status && response?.code === code;
  });
}

test("judicial lifecycle cannot skip decision authentication or instruction acknowledgement", () => {
  assert.doesNotThrow(() => assertJudicialTransition("REFERRAL_SENT", "COURT_ACCEPTED"));
  assert.doesNotThrow(() => assertJudicialTransition("COURT_ACCEPTED", "CASE_LINKED"));
  assert.doesNotThrow(() => assertJudicialTransition("CASE_LINKED", "JUDICIAL_REVIEW"));
  assert.doesNotThrow(() => assertJudicialTransition("JUDICIAL_REVIEW", "DECISION_ISSUED"));
  assert.doesNotThrow(() =>
    assertJudicialTransition("DECISION_ISSUED", "DECISION_AUTHENTICATED"),
  );
  assert.doesNotThrow(() =>
    assertJudicialTransition("DECISION_AUTHENTICATED", "INSTRUCTION_ISSUED"),
  );
  assert.doesNotThrow(() =>
    assertJudicialTransition("INSTRUCTION_ISSUED", "BANK_ACKNOWLEDGED"),
  );
  assert.doesNotThrow(() =>
    assertJudicialTransition("BANK_ACKNOWLEDGED", "EXECUTION_IN_PROGRESS"),
  );

  assertHttpError(
    () => assertJudicialTransition("DECISION_ISSUED", "INSTRUCTION_ISSUED"),
    409,
    "INVALID_JUDICIAL_TRANSITION",
  );
  assertHttpError(
    () => assertJudicialTransition("DECISION_ISSUED", "EXECUTION_IN_PROGRESS"),
    409,
    "INVALID_JUDICIAL_TRANSITION",
  );
  assertHttpError(
    () => assertJudicialTransition("CASE_LINKED", "DECISION_AUTHENTICATED"),
    409,
    "INVALID_JUDICIAL_TRANSITION",
  );
  assertHttpError(
    () => assertJudicialTransition("CLOSED", "JUDICIAL_REVIEW"),
    409,
    "INVALID_JUDICIAL_TRANSITION",
  );
});

test("judicial state machine has no undeclared target statuses", () => {
  const declared = new Set(Object.keys(JUDICIAL_CASE_TRANSITIONS));
  for (const targets of Object.values(JUDICIAL_CASE_TRANSITIONS)) {
    for (const target of targets) {
      assert.ok(declared.has(target), `undeclared judicial status ${target}`);
    }
  }
});

test("fraud alert lifecycle requires triage before investigation and records closure", () => {
  assert.doesNotThrow(() => assertFraudAlertTransition("OPEN", "TRIAGED"));
  assert.doesNotThrow(() => assertFraudAlertTransition("TRIAGED", "INVESTIGATING"));
  assert.doesNotThrow(() => assertFraudAlertTransition("INVESTIGATING", "CONFIRMED"));
  assert.doesNotThrow(() => assertFraudAlertTransition("CONFIRMED", "CLOSED"));
  assert.doesNotThrow(() => assertFraudAlertTransition("TRIAGED", "FALSE_POSITIVE"));

  assertHttpError(
    () => assertFraudAlertTransition("OPEN", "INVESTIGATING"),
    409,
    "INVALID_FRAUD_TRANSITION",
  );
  assertHttpError(
    () => assertFraudAlertTransition("CLOSED", "OPEN"),
    409,
    "INVALID_FRAUD_TRANSITION",
  );
  assertHttpError(
    () => assertFraudAlertTransition("OPEN", "OPEN"),
    409,
    "SAME_FRAUD_STATUS",
  );

  assert.equal(isFraudClosingStatus("CONFIRMED"), true);
  assert.equal(isFraudClosingStatus("FALSE_POSITIVE"), true);
  assert.equal(isFraudClosingStatus("INVESTIGATING"), false);
});

test("fraud state machine has no undeclared target statuses", () => {
  const declared = new Set(Object.keys(FRAUD_ALERT_TRANSITIONS));
  for (const targets of Object.values(FRAUD_ALERT_TRANSITIONS)) {
    for (const target of targets) {
      assert.ok(declared.has(target), `undeclared fraud status ${target}`);
    }
  }
});

test("court roles are tenant-scoped and cannot authenticate decisions as integration staff", () => {
  for (const role of [
    "COURT_ADMIN",
    "JUDGE",
    "COURT_CLERK",
    "COURT_REGISTRY",
    "COURT_INTEGRATION",
  ]) {
    assert.ok(ROLE_DEFINITIONS[role], `missing court role ${role}`);
    assert.equal(ROLE_DEFINITIONS[role].scopeType, "INSTITUTION");
  }

  const judge = permissionsForRole("JUDGE");
  assert.ok(judge.includes("judicial:decision_authenticate"));
  assert.ok(judge.includes("judicial:action_authorize"));
  assert.ok(!judge.includes("judicial:instruction_acknowledge"));

  const integration = permissionsForRole("COURT_INTEGRATION");
  assert.ok(integration.includes("judicial:decision_verify"));
  assert.ok(!integration.includes("judicial:decision_record"));
  assert.ok(!integration.includes("judicial:decision_authenticate"));
  assert.ok(!integration.includes("judicial:action_authorize"));

  const clerk = permissionsForRole("COURT_CLERK");
  assert.ok(clerk.includes("judicial:hearing_manage"));
  assert.ok(!clerk.includes("judicial:decision_authenticate"));
});

test("issuer and platform roles carry fraud permissions without court access", () => {
  assert.ok(permissionsForRole("ISSUER_APPROVER").includes("fraud:manage"));
  assert.ok(permissionsForRole("ISSUER_CHECKER").includes("fraud:screen"));
  assert.ok(permissionsForRole("PLATFORM_OPERATOR").includes("fraud:manage"));
  assert.ok(permissionsForRole("REGULATOR").includes("fraud:read"));
  assert.ok(!permissionsForRole("JUDGE").includes("fraud:read"));
});
