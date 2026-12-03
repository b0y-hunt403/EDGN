import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Pool, PoolClient } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import {
  CreateLegalHoldDto,
  LegalHoldDecisionDto,
  LegalHoldReleaseDecisionDto,
  LegalHoldReleaseRequestDto,
  LegalHoldReviewDto,
} from "./legal.dto";
import {
  BLOCKING_HOLD_STATUSES,
  assertLegalHoldApprovalSeparation,
  assertLegalHoldReleaseSeparation,
  assertLegalHoldTransition,
  validateLegalHoldDates,
} from "./legal-state";

const GLOBAL_READ_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
]);

const HOLD_CREATE_ROLES = new Set([
  "ISSUER_MAKER",
  "ISSUER_APPROVER",
  "ISSUER_OFFICER",
  "INSTITUTION_ADMIN",
  "PLATFORM_OPERATOR",
]);

const HOLD_DECIDE_ROLES = new Set([
  "ISSUER_APPROVER",
  "INSTITUTION_ADMIN",
  "PLATFORM_OPERATOR",
]);

const HOLD_REVIEW_ROLES = new Set([
  "ISSUER_CHECKER",
  "ISSUER_APPROVER",
  "INSTITUTION_ADMIN",
  "PLATFORM_OPERATOR",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface LegalHoldRow {
  id: string;
  reference: string;
  guarantee_id: string;
  claim_id: string | null;
  dispute_id: string | null;
  judicial_case_id: string | null;
  issuer_institution_id: string;
  reason: string;
  hold_type: string;
  requesting_authority: string;
  authority_reference: string | null;
  requested_by_user_id: string;
  approved_by_user_id: string | null;
  released_by_user_id: string | null;
  effective_date: string;
  review_date: string | null;
  expiry_date: string | null;
  status: string;
  approved_at: string | null;
  release_requested_at: string | null;
  release_requested_by: string | null;
  release_reason: string | null;
  released_at: string | null;
  last_reviewed_at: string | null;
  last_review_notes: string | null;
  created_at: string;
  updated_at: string;
  guarantee_reference?: string | null;
  requested_by_name?: string | null;
  approved_by_name?: string | null;
  released_by_name?: string | null;
}

function has(user: NgelpPrincipal, permission: string): boolean {
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

function canRead(user: NgelpPrincipal): boolean {
  return (
    GLOBAL_READ_ROLES.has(user.role) ||
    has(user, "legalhold:read") ||
    HOLD_CREATE_ROLES.has(user.role) ||
    HOLD_REVIEW_ROLES.has(user.role)
  );
}

function mapHold(row: LegalHoldRow) {
  return {
    id: row.id,
    reference: row.reference,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference ?? null,
    claimId: row.claim_id,
    disputeId: row.dispute_id,
    judicialCaseId: row.judicial_case_id,
    issuerInstitutionId: row.issuer_institution_id,
    reason: row.reason,
    holdType: row.hold_type,
    requestingAuthority: row.requesting_authority,
    authorityReference: row.authority_reference,
    requestedByUserId: row.requested_by_user_id,
    requestedByName: row.requested_by_name ?? null,
    approvedByUserId: row.approved_by_user_id,
    approvedByName: row.approved_by_name ?? null,
    releasedByUserId: row.released_by_user_id,
    releasedByName: row.released_by_name ?? null,
    effectiveDate: row.effective_date,
    reviewDate: row.review_date,
    expiryDate: row.expiry_date,
    status: row.status,
    approvedAt: row.approved_at,
    releaseRequestedAt: row.release_requested_at,
    releaseRequestedBy: row.release_requested_by,
    releaseReason: row.release_reason,
    releasedAt: row.released_at,
    lastReviewedAt: row.last_reviewed_at,
    lastReviewNotes: row.last_review_notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

@Injectable()
export class LegalHoldService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  private async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private scope(user: NgelpPrincipal): { global: boolean; institutionId: string } {
    if (!canRead(user)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your role cannot access legal-hold records.",
      });
    }
    const global = GLOBAL_READ_ROLES.has(user.role);
    if (!global && !user.institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An institution context is required.",
      });
    }
    return { global, institutionId: user.institutionId ?? "" };
  }

  private async getScopedHold(
    db: Pool | PoolClient,
    user: NgelpPrincipal,
    idOrRef: string,
  ): Promise<LegalHoldRow> {
    const { global, institutionId } = this.scope(user);
    const { rows } = await db.query<LegalHoldRow>(
      `SELECT lh.*, g.reference AS guarantee_reference,
              ru.full_name AS requested_by_name,
              au.full_name AS approved_by_name,
              lu.full_name AS released_by_name
       FROM legal_hold lh
       JOIN guarantee g ON g.id = lh.guarantee_id
       LEFT JOIN platform_user ru ON ru.id = lh.requested_by_user_id
       LEFT JOIN platform_user au ON au.id = lh.approved_by_user_id
       LEFT JOIN platform_user lu ON lu.id = lh.released_by_user_id
       WHERE (lh.id::text = $1 OR upper(lh.reference) = upper($1))
         AND ($2::boolean OR lh.issuer_institution_id = $3)
       LIMIT 1`,
      [idOrRef, global, institutionId],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "LEGAL_HOLD_NOT_FOUND",
        detail: "Legal hold not found in your scope.",
      });
    }
    return rows[0];
  }

  private async assertLinkedRecords(
    db: Pool | PoolClient,
    input: {
      guaranteeId: string;
      claimId?: string | null;
      disputeId?: string | null;
      judicialCaseId?: string | null;
    },
    institutionId: string,
    global: boolean,
  ): Promise<void> {
    if (!UUID_REGEX.test(input.guaranteeId)) {
      throw new BadRequestException({
        code: "INVALID_GUARANTEE_ID",
        detail: "A valid guarantee id is required.",
      });
    }
    const guarantee = await db.query(
      `SELECT id, issuer_institution_id FROM guarantee
       WHERE id = $1 AND ($2::boolean OR issuer_institution_id = $3)
       LIMIT 1`,
      [input.guaranteeId, global, institutionId],
    );
    if (!guarantee.rows[0]) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The guarantee is outside your institution scope.",
      });
    }
    if (input.claimId) {
      const claim = await db.query(
        "SELECT id FROM claim WHERE id = $1 AND guarantee_id = $2 LIMIT 1",
        [input.claimId, input.guaranteeId],
      );
      if (!claim.rows[0]) {
        throw new BadRequestException({
          code: "CLAIM_LINK_MISMATCH",
          detail: "The linked claim does not belong to the selected guarantee.",
        });
      }
    }
    if (input.disputeId) {
      const dispute = await db.query(
        "SELECT id FROM dispute WHERE id = $1 AND guarantee_id = $2 LIMIT 1",
        [input.disputeId, input.guaranteeId],
      );
      if (!dispute.rows[0]) {
        throw new BadRequestException({
          code: "DISPUTE_LINK_MISMATCH",
          detail: "The linked dispute does not belong to the selected guarantee.",
        });
      }
    }
    if (input.judicialCaseId) {
      const judicial = await db.query(
        "SELECT id FROM judicial_case WHERE id = $1 AND guarantee_id = $2 LIMIT 1",
        [input.judicialCaseId, input.guaranteeId],
      );
      if (!judicial.rows[0]) {
        throw new BadRequestException({
          code: "JUDICIAL_LINK_MISMATCH",
          detail: "The linked judicial case does not belong to the selected guarantee.",
        });
      }
    }
  }

  async list(
    user: NgelpPrincipal,
    query: { status?: string; guaranteeId?: string } = {},
  ) {
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    const conditions = ["($1::boolean OR lh.issuer_institution_id = $2)"];
    if (query.status) {
      values.push(query.status.toUpperCase());
      conditions.push(`lh.status = $${values.length}`);
    }
    if (query.guaranteeId) {
      values.push(query.guaranteeId);
      conditions.push(`lh.guarantee_id = $${values.length}`);
    }
    const { rows } = await this.pool.query<LegalHoldRow>(
      `SELECT lh.*, g.reference AS guarantee_reference,
              ru.full_name AS requested_by_name,
              au.full_name AS approved_by_name,
              lu.full_name AS released_by_name
       FROM legal_hold lh
       JOIN guarantee g ON g.id = lh.guarantee_id
       LEFT JOIN platform_user ru ON ru.id = lh.requested_by_user_id
       LEFT JOIN platform_user au ON au.id = lh.approved_by_user_id
       LEFT JOIN platform_user lu ON lu.id = lh.released_by_user_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY lh.created_at DESC
       LIMIT 300`,
      values,
    );
    return { content: rows.map(mapHold), totalElements: rows.length };
  }

  async get(user: NgelpPrincipal, idOrRef: string) {
    const hold = await this.getScopedHold(this.pool, user, idOrRef);
    const [events, evidence] = await Promise.all([
      this.pool.query(
        `SELECT e.*, u.full_name AS actor_name
         FROM legal_hold_event e
         LEFT JOIN platform_user u ON u.id = e.actor_user_id
         WHERE e.legal_hold_id = $1 ORDER BY e.created_at ASC`,
        [hold.id],
      ),
      this.pool.query(
        `SELECT e.id, e.reference, e.title, e.category, e.status,
                e.document_id, e.retention_until, e.created_at
         FROM evidence_record e
         WHERE e.guarantee_id = $1 OR e.legal_hold_id = $2
         ORDER BY e.created_at DESC`,
        [hold.guarantee_id, hold.id],
      ),
    ]);
    return {
      ...mapHold(hold),
      events: events.rows.map((row) => ({
        id: row.id,
        action: row.action,
        fromStatus: row.from_status,
        toStatus: row.to_status,
        actorName: row.actor_name,
        reason: row.reason,
        createdAt: row.created_at,
      })),
      evidence: evidence.rows,
    };
  }

  async create(user: NgelpPrincipal, input: CreateLegalHoldDto, correlationId?: string) {
    if (!HOLD_CREATE_ROLES.has(user.role) && !has(user, "legalhold:create")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized legal or issuer officers may create a legal hold.",
      });
    }
    const global = GLOBAL_READ_ROLES.has(user.role);
    const institutionId = user.institutionId ?? "";
    if (!global && !institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An institution context is required.",
      });
    }
    validateLegalHoldDates({
      effectiveDate: input.effectiveDate,
      reviewDate: input.reviewDate,
      expiryDate: input.expiryDate,
    });
    const status = input.submit ? "PENDING_APPROVAL" : "DRAFT";

    const hold = await this.withTransaction(async (client) => {
      await this.assertLinkedRecords(
        client,
        {
          guaranteeId: input.guaranteeId,
          claimId: input.claimId,
          disputeId: input.disputeId,
          judicialCaseId: input.judicialCaseId,
        },
        institutionId,
        global,
      );
      const guaranteeRes = await client.query<{ issuer_institution_id: string }>(
        "SELECT issuer_institution_id FROM guarantee WHERE id = $1 FOR UPDATE",
        [input.guaranteeId],
      );
      const issuerInstitutionId = guaranteeRes.rows[0].issuer_institution_id;
      if (!global && issuerInstitutionId !== institutionId) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "Legal holds are created by the issuing institution.",
        });
      }

      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_legal_hold')::text AS seq",
      );
      const reference = `LH-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const inserted = await client.query<LegalHoldRow>(
        `INSERT INTO legal_hold
           (reference, guarantee_id, claim_id, dispute_id, judicial_case_id,
            issuer_institution_id, reason, hold_type, requesting_authority,
            authority_reference, requested_by_user_id, effective_date, review_date,
            expiry_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING *`,
        [
          reference,
          input.guaranteeId,
          input.claimId ?? null,
          input.disputeId ?? null,
          input.judicialCaseId ?? null,
          issuerInstitutionId,
          input.reason.trim(),
          (input.holdType ?? "COURT_ORDER").toUpperCase(),
          input.requestingAuthority.trim(),
          input.authorityReference?.trim() || null,
          user.sub,
          input.effectiveDate,
          input.reviewDate ?? null,
          input.expiryDate ?? null,
          status,
        ],
      );
      await client.query(
        `INSERT INTO legal_hold_event
           (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
         VALUES ($1,'CREATED',NULL,$2,$3,$4)`,
        [inserted.rows[0].id, status, user.sub, input.reason.trim()],
      );
      if (input.disputeId) {
        await client.query(
          `UPDATE dispute SET legal_hold_id = $2, updated_at = now() WHERE id = $1`,
          [input.disputeId, inserted.rows[0].id],
        );
      }
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: issuerInstitutionId,
          action: "LEGAL_HOLD_CREATED",
          entityType: "legal_hold",
          entityId: inserted.rows[0].id,
          detail: `${reference} ${status} for ${input.requestingAuthority}`,
          resultingState: status,
          correlationId,
        },
        client,
      );
      return inserted.rows[0];
    });

    if (status === "PENDING_APPROVAL") {
      await this.notifications.emitForInstitution(hold.issuer_institution_id, {
        category: "workflow",
        title: "Legal hold awaiting approval",
        message: `${hold.reference} from ${hold.requesting_authority} requires an authorized decision.`,
        href: `/bank/legal-holds`,
        entityType: "legal_hold",
        entityId: hold.id,
      });
    }
    return this.get(user, hold.id);
  }

  async submit(user: NgelpPrincipal, idOrRef: string, correlationId?: string) {
    const hold = await this.getScopedHold(this.pool, user, idOrRef);
    if (!HOLD_CREATE_ROLES.has(user.role) && !has(user, "legalhold:create")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your role cannot submit a legal hold for approval.",
      });
    }
    assertLegalHoldTransition(hold.status, "PENDING_APPROVAL");

    await this.withTransaction(async (client) => {
      await client.query(
        "SELECT id FROM guarantee WHERE id = $1 FOR UPDATE",
        [hold.guarantee_id],
      );
      await client.query(
        `UPDATE legal_hold SET status = 'PENDING_APPROVAL', updated_at = now() WHERE id = $1`,
        [hold.id],
      );
      await client.query(
        `INSERT INTO legal_hold_event
           (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
         VALUES ($1,'SUBMITTED',$2,'PENDING_APPROVAL',$3,$4)`,
        [hold.id, hold.status, user.sub, "Submitted for authorized approval"],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: hold.issuer_institution_id,
          action: "LEGAL_HOLD_SUBMITTED",
          entityType: "legal_hold",
          entityId: hold.id,
          previousState: hold.status,
          resultingState: "PENDING_APPROVAL",
          detail: `${hold.reference} submitted for approval`,
          correlationId,
        },
        client,
      );
    });
    return this.get(user, hold.id);
  }

  async decide(
    user: NgelpPrincipal,
    idOrRef: string,
    input: LegalHoldDecisionDto,
    correlationId?: string,
  ) {
    if (!HOLD_DECIDE_ROLES.has(user.role) && !has(user, "legalhold:approve")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized legal-hold approver may decide this hold.",
      });
    }
    const hold = await this.getScopedHold(this.pool, user, idOrRef);
    if (hold.status !== "PENDING_APPROVAL") {
      throw new ConflictException({
        code: "LEGAL_HOLD_NOT_PENDING",
        detail: `Legal hold ${hold.reference} is ${hold.status} and cannot be decided.`,
      });
    }
    assertLegalHoldApprovalSeparation({
      requestedByUserId: hold.requested_by_user_id,
      approverUserId: user.sub,
    });

    const nextStatus = input.decision === "APPROVE" ? "ACTIVE" : "REJECTED";
    assertLegalHoldTransition(hold.status, nextStatus);

    await this.withTransaction(async (client) => {
      await client.query(
        "SELECT id FROM guarantee WHERE id = $1 FOR UPDATE",
        [hold.guarantee_id],
      );
      if (nextStatus === "ACTIVE") {
        const existing = await client.query<{ reference: string }>(
          `SELECT reference FROM legal_hold
           WHERE guarantee_id = $1
             AND id <> $2
             AND status = ANY($3::text[])
           LIMIT 1`,
          [hold.guarantee_id, hold.id, [...BLOCKING_HOLD_STATUSES]],
        );
        if (existing.rows[0]) {
          throw new ConflictException({
            code: "LEGAL_HOLD_ALREADY_ACTIVE",
            detail: `Guarantee already has an active legal hold (${existing.rows[0].reference}). Release it before activating another.`,
          });
        }
      }
      await client.query(
        `UPDATE legal_hold
         SET status = $2,
             approved_by_user_id = CASE WHEN $2::varchar = 'ACTIVE' THEN $3 ELSE approved_by_user_id END,
             approved_at = CASE WHEN $2::varchar = 'ACTIVE' THEN now() ELSE approved_at END,
             updated_at = now()
         WHERE id = $1`,
        [hold.id, nextStatus, user.sub],
      );
      await client.query(
        `INSERT INTO legal_hold_event
           (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          hold.id,
          nextStatus === "ACTIVE" ? "APPROVED_AND_ACTIVATED" : "REJECTED",
          hold.status,
          nextStatus,
          user.sub,
          input.reason.trim(),
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: hold.issuer_institution_id,
          action: nextStatus === "ACTIVE" ? "LEGAL_HOLD_ACTIVATED" : "LEGAL_HOLD_REJECTED",
          entityType: "legal_hold",
          entityId: hold.id,
          detail: `${hold.reference}: ${input.reason}`,
          previousState: hold.status,
          resultingState: nextStatus,
          correlationId,
        },
        client,
      );
    });

    await this.notifications.emitForInstitution(hold.issuer_institution_id, {
      category: "security",
      title:
        nextStatus === "ACTIVE"
          ? "Legal hold activated"
          : "Legal hold rejected",
      message: `${hold.reference}: ${input.reason}`,
      href: `/bank/legal-holds`,
      entityType: "legal_hold",
      entityId: hold.id,
    });
    return this.get(user, hold.id);
  }

  async review(
    user: NgelpPrincipal,
    idOrRef: string,
    input: LegalHoldReviewDto,
    correlationId?: string,
  ) {
    if (!HOLD_REVIEW_ROLES.has(user.role) && !has(user, "legalhold:review")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your role cannot review legal holds.",
      });
    }
    const hold = await this.getScopedHold(this.pool, user, idOrRef);
    if (!["ACTIVE", "UNDER_REVIEW"].includes(hold.status)) {
      throw new ConflictException({
        code: "LEGAL_HOLD_NOT_REVIEWABLE",
        detail: `Legal hold ${hold.reference} is ${hold.status} and cannot be reviewed.`,
      });
    }
    const requestRelease = input.outcome === "REQUEST_RELEASE";
    const nextStatus = requestRelease ? "RELEASE_REQUESTED" : "ACTIVE";
    assertLegalHoldTransition(hold.status, nextStatus);
    if (requestRelease && !input.releaseReason) {
      throw new BadRequestException({
        code: "RELEASE_REASON_REQUIRED",
        detail: "A release reason is required when requesting hold release.",
      });
    }

    await this.withTransaction(async (client) => {
      await client.query(
        "SELECT id FROM guarantee WHERE id = $1 FOR UPDATE",
        [hold.guarantee_id],
      );
      await client.query(
        `UPDATE legal_hold
         SET status = $2,
             last_reviewed_at = now(),
             last_review_notes = $3,
             review_date = COALESCE($4, review_date),
             release_requested_at = CASE WHEN $2::varchar = 'RELEASE_REQUESTED' THEN now() ELSE release_requested_at END,
             release_requested_by = CASE WHEN $2::varchar = 'RELEASE_REQUESTED' THEN $5 ELSE release_requested_by END,
             release_reason = CASE WHEN $2::varchar = 'RELEASE_REQUESTED' THEN $6 ELSE release_reason END,
             updated_at = now()
         WHERE id = $1`,
        [
          hold.id,
          nextStatus,
          input.notes.trim(),
          input.nextReviewDate ?? null,
          user.sub,
          input.releaseReason?.trim() || null,
        ],
      );
      await client.query(
        `INSERT INTO legal_hold_event
           (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          hold.id,
          requestRelease ? "RELEASE_REQUESTED" : "REVIEWED",
          hold.status,
          nextStatus,
          user.sub,
          input.releaseReason?.trim() || input.notes.trim(),
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: hold.issuer_institution_id,
          action: requestRelease
            ? "LEGAL_HOLD_RELEASE_REQUESTED"
            : "LEGAL_HOLD_REVIEWED",
          entityType: "legal_hold",
          entityId: hold.id,
          detail: input.notes.trim(),
          previousState: hold.status,
          resultingState: nextStatus,
          correlationId,
        },
        client,
      );
    });
    return this.get(user, hold.id);
  }

  async requestRelease(
    user: NgelpPrincipal,
    idOrRef: string,
    input: LegalHoldReleaseRequestDto,
    correlationId?: string,
  ) {
    const hold = await this.getScopedHold(this.pool, user, idOrRef);
    if (
      !HOLD_REVIEW_ROLES.has(user.role) &&
      !HOLD_CREATE_ROLES.has(user.role) &&
      !has(user, "legalhold:release")
    ) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your role cannot request legal-hold release.",
      });
    }
    assertLegalHoldTransition(hold.status, "RELEASE_REQUESTED");

    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE legal_hold
         SET status = 'RELEASE_REQUESTED', release_requested_at = now(),
             release_requested_by = $2, release_reason = $3, updated_at = now()
         WHERE id = $1`,
        [hold.id, user.sub, input.reason.trim()],
      );
      await client.query(
        `INSERT INTO legal_hold_event
           (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
         VALUES ($1,'RELEASE_REQUESTED',$2,'RELEASE_REQUESTED',$3,$4)`,
        [hold.id, hold.status, user.sub, input.reason.trim()],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: hold.issuer_institution_id,
          action: "LEGAL_HOLD_RELEASE_REQUESTED",
          entityType: "legal_hold",
          entityId: hold.id,
          detail: input.reason.trim(),
          previousState: hold.status,
          resultingState: "RELEASE_REQUESTED",
          correlationId,
        },
        client,
      );
    });
    return this.get(user, hold.id);
  }

  async decideRelease(
    user: NgelpPrincipal,
    idOrRef: string,
    input: LegalHoldReleaseDecisionDto,
    correlationId?: string,
  ) {
    if (!HOLD_DECIDE_ROLES.has(user.role) && !has(user, "legalhold:release")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized officer may release a legal hold.",
      });
    }
    const hold = await this.getScopedHold(this.pool, user, idOrRef);
    if (hold.status !== "RELEASE_REQUESTED") {
      throw new ConflictException({
        code: "LEGAL_HOLD_RELEASE_NOT_PENDING",
        detail: `Legal hold ${hold.reference} is ${hold.status}.`,
      });
    }
    assertLegalHoldReleaseSeparation({
      requestedByUserId: hold.release_requested_by,
      releasedByUserId: user.sub,
    });

    const nextStatus = input.decision === "APPROVE" ? "RELEASED" : "ACTIVE";
    assertLegalHoldTransition(hold.status, nextStatus);

    await this.withTransaction(async (client) => {
      await client.query(
        "SELECT id FROM guarantee WHERE id = $1 FOR UPDATE",
        [hold.guarantee_id],
      );
      await client.query(
        `UPDATE legal_hold
         SET status = $2,
             released_by_user_id = CASE WHEN $2::varchar = 'RELEASED' THEN $3 ELSE released_by_user_id END,
             released_at = CASE WHEN $2::varchar = 'RELEASED' THEN now() ELSE released_at END,
             release_reason = $4,
             updated_at = now()
         WHERE id = $1`,
        [hold.id, nextStatus, user.sub, input.reason.trim()],
      );
      await client.query(
        `INSERT INTO legal_hold_event
           (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          hold.id,
          nextStatus === "RELEASED" ? "RELEASED" : "RELEASE_REJECTED",
          hold.status,
          nextStatus,
          user.sub,
          input.reason.trim(),
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: hold.issuer_institution_id,
          action: nextStatus === "RELEASED" ? "LEGAL_HOLD_RELEASED" : "LEGAL_HOLD_RELEASE_REJECTED",
          entityType: "legal_hold",
          entityId: hold.id,
          detail: input.reason.trim(),
          previousState: hold.status,
          resultingState: nextStatus,
          correlationId,
        },
        client,
      );
    });

    await this.notifications.emitForInstitution(hold.issuer_institution_id, {
      category: "security",
      title: nextStatus === "RELEASED" ? "Legal hold released" : "Legal-hold release rejected",
      message: `${hold.reference}: ${input.reason}`,
      href: `/bank/legal-holds`,
      entityType: "legal_hold",
      entityId: hold.id,
    });
    return this.get(user, hold.id);
  }

  async hasActiveHold(guaranteeId: string | null | undefined): Promise<boolean> {
    if (!guaranteeId) return false;
    const { rows } = await this.pool.query(
      `SELECT 1 FROM legal_hold
       WHERE guarantee_id = $1
         AND status = ANY($2::text[])
         AND effective_date <= CURRENT_DATE
         AND (expiry_date IS NULL OR expiry_date >= CURRENT_DATE)
       LIMIT 1`,
      [guaranteeId, [...BLOCKING_HOLD_STATUSES]],
    );
    return Boolean(rows[0]);
  }

  async activeHoldForGuarantee(
    user: NgelpPrincipal,
    guaranteeId: string,
  ) {
    this.scope(user);
    const { rows } = await this.pool.query(
      `SELECT lh.id, lh.reference, lh.status, lh.reason, lh.requesting_authority
       FROM legal_hold lh
       WHERE lh.guarantee_id = $1
         AND lh.status = ANY($2::text[])
         AND lh.effective_date <= CURRENT_DATE
         AND (lh.expiry_date IS NULL OR lh.expiry_date >= CURRENT_DATE)
       ORDER BY lh.created_at DESC LIMIT 1`,
      [guaranteeId, [...BLOCKING_HOLD_STATUSES]],
    );
    return rows[0] ?? null;
  }

  async assertNoActiveHold(
    client: PoolClient,
    guaranteeId: string | null | undefined,
  ): Promise<void> {
    if (!guaranteeId) return;
    const guarantee = await client.query(
      "SELECT id FROM guarantee WHERE id = $1 FOR UPDATE",
      [guaranteeId],
    );
    if (!guarantee.rows[0]) return;
    const { rows } = await client.query<{ reference: string }>(
      `SELECT reference FROM legal_hold
       WHERE guarantee_id = $1
         AND status = ANY($2::text[])
         AND effective_date <= CURRENT_DATE
         AND (expiry_date IS NULL OR expiry_date >= CURRENT_DATE)
       LIMIT 1`,
      [guaranteeId, [...BLOCKING_HOLD_STATUSES]],
    );
    if (rows[0]) {
      throw new ConflictException({
        code: "LEGAL_HOLD_ACTIVE",
        detail: `Operation blocked by active legal hold ${rows[0].reference}.`,
      });
    }
  }
}
