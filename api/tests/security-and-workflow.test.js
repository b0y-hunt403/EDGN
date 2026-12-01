const test = require("node:test");
const assert = require("node:assert/strict");
const {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} = require("@nestjs/common");

const {
  assertTransitionAllowed,
  assertSeparationOfDuties,
  assertClaimTransitionAllowed,
  assertLifecycleRequestValid,
  assertLifecycleDecisionAllowed,
  assertDisputeDecisionAllowed,
  toIsoDateOnly,
} = require("../dist/workspace/workflow-state-machine");
const { DocumentsService } = require("../dist/documents/documents.service");

function createDocumentsService(poolQuery) {
  const pool = { query: poolQuery };
  const config = { get: () => undefined };
  const audit = { record: async () => undefined };
  return new DocumentsService(pool, config, audit);
}

test("workflow state machine enforces valid transitions and reasons", () => {
  assert.equal(assertTransitionAllowed("DRAFT", "SUBMITTED"), "DRAFT");
  assert.throws(
    () => assertTransitionAllowed("ISSUER_REJECTED", "SUBMITTED"),
    ConflictException,
  );
  assert.throws(
    () => assertTransitionAllowed("PENDING_APPROVER", "ISSUER_REJECTED", "no"),
    BadRequestException,
  );
});

test("separation of duties blocks maker/checker/approver self-review", () => {
  assert.throws(
    () =>
      assertSeparationOfDuties({
        stage: "CHECKER",
        actorUserId: "u1",
        makerUserId: "u1",
        checkerUserId: null,
      }),
    ForbiddenException,
  );
  assert.throws(
    () =>
      assertSeparationOfDuties({
        stage: "APPROVER",
        actorUserId: "u2",
        makerUserId: "u1",
        checkerUserId: "u2",
      }),
    ForbiddenException,
  );
  assert.doesNotThrow(() =>
    assertSeparationOfDuties({
      stage: "APPROVER",
      actorUserId: "u3",
      makerUserId: "u1",
      checkerUserId: "u2",
    }),
  );
});

test("claim state machine enforces transitions, partial amounts, and rejection reasons", () => {
  assert.doesNotThrow(() =>
    assertClaimTransitionAllowed({
      currentStatus: "SUBMITTED",
      targetStatus: "UNDER_REVIEW",
      claimAmount: 1000,
    }),
  );
  assert.throws(
    () =>
      assertClaimTransitionAllowed({
        currentStatus: "SUBMITTED",
        targetStatus: "SETTLED",
        claimAmount: 1000,
      }),
    ConflictException,
  );
  assert.throws(
    () =>
      assertClaimTransitionAllowed({
        currentStatus: "REJECTED",
        targetStatus: "APPROVED",
        claimAmount: 1000,
      }),
    ConflictException,
  );
  assert.throws(
    () =>
      assertClaimTransitionAllowed({
        currentStatus: "DOCUMENT_VERIFICATION",
        targetStatus: "PARTIALLY_APPROVED",
        claimAmount: 1000,
        approvedAmount: 1000,
        reason: "Full amount should not use partial",
      }),
    BadRequestException,
  );
  assert.throws(
    () =>
      assertClaimTransitionAllowed({
        currentStatus: "DOCUMENT_VERIFICATION",
        targetStatus: "PARTIALLY_APPROVED",
        claimAmount: 1000,
        approvedAmount: 600,
        reason: "no",
      }),
    BadRequestException,
  );
  assert.doesNotThrow(() =>
    assertClaimTransitionAllowed({
      currentStatus: "DOCUMENT_VERIFICATION",
      targetStatus: "PARTIALLY_APPROVED",
      claimAmount: 1000,
      approvedAmount: 600,
      reason: "Verified partial invoice shortfall",
    }),
  );
});

test("lifecycle validation blocks discharged guarantees, invalid dates, and duplicate approvals", () => {
  assert.equal(toIsoDateOnly(new Date("2027-12-31T00:00:00Z")), "2027-12-31");

  assert.throws(
    () =>
      assertLifecycleRequestValid({
        requestType: "Extension",
        guaranteeStatus: "ACTIVE",
        dischargeStatus: "DISCHARGED",
        currentExpiryDate: "2026-12-31",
        proposedExpiryDate: "2027-12-31",
      }),
    ConflictException,
  );

  assert.throws(
    () =>
      assertLifecycleRequestValid({
        requestType: "Extension",
        guaranteeStatus: "ACTIVE",
        dischargeStatus: "NOT_DISCHARGED",
        currentExpiryDate: "2026-12-31",
        proposedExpiryDate: "2026-12-30",
      }),
    BadRequestException,
  );

  assert.throws(
    () =>
      assertLifecycleRequestValid({
        requestType: "Amendment",
        guaranteeStatus: "ACTIVE",
        dischargeStatus: "NOT_DISCHARGED",
        currentExpiryDate: "2026-12-31",
      }),
    BadRequestException,
  );

  assert.throws(
    () =>
      assertLifecycleDecisionAllowed({
        currentStatus: "APPROVED",
        requestType: "Extension",
        decision: "APPROVED",
        currentExpiryDate: "2026-12-31",
        proposedExpiryDate: "2027-12-31",
      }),
    ConflictException,
  );

  assert.doesNotThrow(() =>
    assertLifecycleDecisionAllowed({
      currentStatus: "PENDING_APPROVAL",
      requestType: "Extension",
      decision: "APPROVED",
      currentExpiryDate: "2026-12-31",
      proposedExpiryDate: new Date("2027-12-31T00:00:00Z"),
    }),
  );
});

test("dispute decision guard blocks non-appeal decisions on closed disputes", () => {
  assert.throws(
    () => assertDisputeDecisionAllowed({ currentStatus: "CLOSED", isAppeal: false }),
    ConflictException,
  );
  assert.doesNotThrow(() =>
    assertDisputeDecisionAllowed({ currentStatus: "CLOSED", isAppeal: true }),
  );
});

test("DocumentsService blocks path traversal storage keys and invalid entity types", async () => {
  const docId = "11111111-1111-4111-8111-111111111111";
  const user = {
    sub: "22222222-2222-4222-8222-222222222222",
    email: "officer@bank.et",
    role: "ISSUER_MAKER",
    institutionId: "33333333-3333-4333-8333-333333333333",
  };

  const svc = createDocumentsService(async (sql) => {
    if (sql.includes("FROM institution")) {
      return { rows: [{ legal_name: "Demo Bank" }] };
    }
    if (sql.includes("FROM document d")) {
      return {
        rows: [
          {
            id: docId,
            storage_key: "../../etc/passwd",
            original_filename: "passwd",
            mime_type: "text/plain",
            sha256_hash: "0".repeat(64),
          },
        ],
      };
    }
    return { rows: [] };
  });

  await assert.rejects(() => svc.download(user, docId), ForbiddenException);

  const pdfBuffer = Buffer.from("%PDF-1.4\n%test\n");
  await assert.rejects(
    () =>
      svc.upload(
        user,
        {
          originalname: "test.pdf",
          mimetype: "application/pdf",
          size: pdfBuffer.length,
          buffer: pdfBuffer,
        },
        {
          entityType: "UNKNOWN_TYPE",
          entityId: docId,
          category: "Test",
        },
      ),
    BadRequestException,
  );

  await assert.rejects(
    () =>
      svc.upload(
        user,
        {
          originalname: "test.pdf",
          mimetype: "application/pdf",
          size: pdfBuffer.length,
          buffer: pdfBuffer,
        },
        {
          entityType: "CLAIM",
          entityId: "not-a-uuid",
          category: "Claim Demand",
        },
      ),
    BadRequestException,
  );

  await assert.rejects(
    () =>
      svc.upload(
        user,
        {
          originalname: "test.pdf",
          mimetype: "application/pdf",
          size: pdfBuffer.length,
          buffer: pdfBuffer,
        },
        {
          entityType: "CLAIM",
          entityId: docId,
          category: "Claim Demand",
        },
      ),
    ForbiddenException,
  );
});
