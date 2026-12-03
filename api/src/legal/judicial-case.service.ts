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
  AcknowledgeJudicialInstructionDto,
  AuthenticateJudicialDecisionDto,
  AuthorizeJudicialActionDto,
  AcceptJudicialCaseDto,
  AssignJudicialCaseDto,
  CloseJudicialCaseDto,
  CreateHearingDto,
  CreateInformationRequestDto,
  CreateJudicialInstructionDto,
  CreateJudicialReferralDto,
  DecideAppealDto,
  ExecuteJudicialInstructionDto,
  FileAppealDto,
  JudicialCaseListQueryDto,
  LinkCourtCaseDto,
  RecordJudicialDecisionDto,
  RejectJudicialInstructionDto,
  RespondInformationRequestDto,
  UpdateHearingDto,
  UpdateJudicialCaseDto,
  UpsertCourtProfileDto,
} from "./judicial.dto";
import { assertJudicialTransition } from "./judicial-state";

const GLOBAL_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
]);

const COURT_READ_ROLES = new Set([
  "COURT_ADMIN",
  "JUDGE",
  "COURT_CLERK",
  "COURT_REGISTRY",
  "COURT_INTEGRATION",
]);

const COURT_MANAGE_ROLES = new Set([
  "COURT_ADMIN",
  "JUDGE",
  "COURT_CLERK",
  "COURT_REGISTRY",
]);

const COURT_DECISION_ROLES = new Set(["COURT_ADMIN", "JUDGE"]);
const COURT_AUTH_ROLES = new Set(["COURT_ADMIN", "JUDGE"]);
const REFER_ROLES = new Set([
  "ISSUER_APPROVER",
  "INSTITUTION_ADMIN",
  "PLATFORM_OPERATOR",
]);
const ISSUER_ACK_ROLES = new Set([
  "ISSUER_APPROVER",
  "ISSUER_SIGNATORY",
  "ISSUER_OFFICER",
  "INSTITUTION_ADMIN",
]);
const PLATFORM_MANAGE_ROLES = new Set(["PLATFORM_OPERATOR"]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface JudicialCaseRow {
  id: string;
  reference: string;
  court_case_number: string | null;
  court_name: string;
  court_institution_id: string | null;
  court_level: string | null;
  jurisdiction: string | null;
  case_type: string;
  guarantee_id: string;
  claim_id: string | null;
  dispute_id: string | null;
  issuer_institution_id: string;
  status: string;
  source_channel: string;
  external_reference: string | null;
  filing_date: string | null;
  notes: string | null;
  assigned_judge_user_id: string | null;
  court_clerk_user_id: string | null;
  accepted_at: string | null;
  case_linked_at: string | null;
  decision_status: string;
  appeal_status: string;
  execution_status: string;
  authentication_status: string;
  confidentiality: string;
  closure_reason: string | null;
  closed_at: string | null;
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
  guarantee_reference?: string | null;
  dispute_reference?: string | null;
  court_institution_name?: string | null;
  created_by_name?: string | null;
  assigned_judge_name?: string | null;
  court_clerk_name?: string | null;
}

function mapCase(row: JudicialCaseRow) {
  return {
    id: row.id,
    reference: row.reference,
    courtCaseNumber: row.court_case_number,
    courtName: row.court_name,
    courtInstitutionId: row.court_institution_id,
    courtInstitutionName: row.court_institution_name ?? null,
    courtLevel: row.court_level,
    jurisdiction: row.jurisdiction,
    caseType: row.case_type,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference ?? null,
    claimId: row.claim_id,
    disputeId: row.dispute_id,
    disputeReference: row.dispute_reference ?? null,
    issuerInstitutionId: row.issuer_institution_id,
    status: row.status,
    sourceChannel: row.source_channel,
    externalReference: row.external_reference,
    filingDate: row.filing_date,
    notes: row.notes,
    assignedJudgeUserId: row.assigned_judge_user_id,
    assignedJudgeName: row.assigned_judge_name ?? null,
    courtClerkUserId: row.court_clerk_user_id,
    courtClerkName: row.court_clerk_name ?? null,
    acceptedAt: row.accepted_at,
    caseLinkedAt: row.case_linked_at,
    decisionStatus: row.decision_status,
    appealStatus: row.appeal_status,
    executionStatus: row.execution_status,
    authenticationStatus: row.authentication_status,
    confidentiality: row.confidentiality,
    closureReason: row.closure_reason,
    closedAt: row.closed_at,
    createdByUserId: row.created_by_user_id,
    createdByName: row.created_by_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const CASE_SELECT = `
  SELECT jc.*, g.reference AS guarantee_reference,
         d.case_number AS dispute_reference,
         ci.legal_name AS court_institution_name,
         u.full_name AS created_by_name,
         ju.full_name AS assigned_judge_name,
         cu.full_name AS court_clerk_name
  FROM judicial_case jc
  JOIN guarantee g ON g.id = jc.guarantee_id
  LEFT JOIN dispute d ON d.id = jc.dispute_id
  LEFT JOIN institution ci ON ci.id = jc.court_institution_id
  LEFT JOIN platform_user u ON u.id = jc.created_by_user_id
  LEFT JOIN platform_user ju ON ju.id = jc.assigned_judge_user_id
  LEFT JOIN platform_user cu ON cu.id = jc.court_clerk_user_id
`;

@Injectable()
export class JudicialCaseService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  private has(user: NgelpPrincipal, permission: string): boolean {
    return Array.isArray(user.permissions) && user.permissions.includes(permission);
  }

  private isCourtRole(role: string): boolean {
    return COURT_READ_ROLES.has(role);
  }

  private scope(user: NgelpPrincipal): { global: boolean; institutionId: string } {
    const global = GLOBAL_ROLES.has(user.role);
    if (!global && !user.institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An institution context is required.",
      });
    }
    return { global, institutionId: user.institutionId ?? "" };
  }

  private visibilitySql(): string {
    return `(
      $1::boolean
      OR jc.issuer_institution_id = $2
      OR jc.court_institution_id = $2
    )`;
  }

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

  private async loadCase(
    user: NgelpPrincipal,
    idOrRef: string,
    client: Pool | PoolClient = this.pool,
  ): Promise<JudicialCaseRow> {
    const { global, institutionId } = this.scope(user);
    const { rows } = await client.query<JudicialCaseRow>(
      `${CASE_SELECT}
       WHERE (jc.id::text = $3 OR upper(jc.reference) = upper($3))
         AND ${this.visibilitySql()}
       LIMIT 1`,
      [global, institutionId, idOrRef],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "JUDICIAL_CASE_NOT_FOUND",
        detail: "Judicial case not found in your scope.",
      });
    }
    return rows[0];
  }

  private assertCourtOwnership(user: NgelpPrincipal, row: JudicialCaseRow): void {
    if (GLOBAL_ROLES.has(user.role)) return;
    if (!COURT_READ_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "COURT_SCOPE_REQUIRED",
        detail: "Only an authorized court officer may perform this operation.",
      });
    }
    if (row.court_institution_id !== user.institutionId) {
      throw new ForbiddenException({
        code: "CROSS_COURT_DENIED",
        detail: "This case belongs to another court institution.",
      });
    }
  }

  private async recordEvent(
    client: PoolClient,
    row: JudicialCaseRow,
    user: NgelpPrincipal,
    eventType: string,
    fromStatus: string | null,
    toStatus: string,
    detail: string,
    metadata: Record<string, unknown> = {},
    correlationId?: string,
  ): Promise<void> {
    await client.query(
      `INSERT INTO judicial_case_event
         (judicial_case_id, event_type, from_status, to_status, actor_user_id,
          actor_name, actor_role, detail, metadata, correlation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)`,
      [
        row.id,
        eventType,
        fromStatus,
        toStatus,
        user.sub,
        user.email || user.sub,
        user.role,
        detail.slice(0, 2000),
        JSON.stringify(metadata),
        correlationId ?? null,
      ],
    );
  }

  private async transition(
    client: PoolClient,
    row: JudicialCaseRow,
    target: string,
    extra: {
      courtCaseNumber?: string | null;
      externalReference?: string | null;
      notes?: string | null;
      closureReason?: string | null;
      acceptedAt?: boolean;
      caseLinkedAt?: boolean;
      closedAt?: boolean;
      decisionStatus?: string;
      appealStatus?: string;
      executionStatus?: string;
      authenticationStatus?: string;
    } = {},
  ): Promise<JudicialCaseRow> {
    if (target !== row.status) {
      assertJudicialTransition(row.status, target);
    }
    const { rows } = await client.query<JudicialCaseRow>(
      `UPDATE judicial_case
       SET status = $2,
           court_case_number = COALESCE($3, court_case_number),
           external_reference = COALESCE($4, external_reference),
           notes = COALESCE($5, notes),
           closure_reason = COALESCE($6, closure_reason),
           accepted_at = CASE WHEN $7::boolean THEN COALESCE(accepted_at, now()) ELSE accepted_at END,
           case_linked_at = CASE WHEN $8::boolean THEN COALESCE(case_linked_at, now()) ELSE case_linked_at END,
           closed_at = CASE WHEN $9::boolean THEN COALESCE(closed_at, now()) ELSE closed_at END,
           decision_status = COALESCE($10, decision_status),
           appeal_status = COALESCE($11, appeal_status),
           execution_status = COALESCE($12, execution_status),
           authentication_status = COALESCE($13, authentication_status),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        row.id,
        target,
        extra.courtCaseNumber ?? null,
        extra.externalReference ?? null,
        extra.notes ?? null,
        extra.closureReason ?? null,
        extra.acceptedAt ?? false,
        extra.caseLinkedAt ?? false,
        extra.closedAt ?? false,
        extra.decisionStatus ?? null,
        extra.appealStatus ?? null,
        extra.executionStatus ?? null,
        extra.authenticationStatus ?? null,
      ],
    );
    return rows[0];
  }

  async list(user: NgelpPrincipal, query: JudicialCaseListQueryDto = {}) {
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    const conditions = [this.visibilitySql()];
    if (query.status) {
      values.push(query.status.toUpperCase());
      conditions.push(`jc.status = $${values.length}`);
    }
    if (query.courtInstitutionId) {
      values.push(query.courtInstitutionId);
      conditions.push(`jc.court_institution_id = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(jc.reference) LIKE $${values.length}
          OR lower(coalesce(jc.court_case_number,'')) LIKE $${values.length}
          OR lower(coalesce(g.reference,'')) LIKE $${values.length}
          OR lower(jc.court_name) LIKE $${values.length})`,
      );
    }
    const page = Math.max(0, Number(query.page ?? 0) || 0);
    const size = Math.min(200, Math.max(1, Number(query.size ?? 50) || 50));
    values.push(size, page * size);
    const { rows } = await this.pool.query<JudicialCaseRow>(
      `${CASE_SELECT}
       WHERE ${conditions.join(" AND ")}
       ORDER BY jc.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return { content: rows.map(mapCase), totalElements: rows.length, page, size };
  }

  async get(user: NgelpPrincipal, idOrRef: string) {
    const row = await this.loadCase(user, idOrRef);
    const [events, hearings, infoRequests, decisions, appeals, instructions, evidence] =
      await Promise.all([
        this.pool.query(
          `SELECT * FROM judicial_case_event WHERE judicial_case_id = $1 ORDER BY created_at ASC LIMIT 500`,
          [row.id],
        ),
        this.pool.query(
          `SELECT * FROM judicial_hearing WHERE judicial_case_id = $1 ORDER BY scheduled_at ASC`,
          [row.id],
        ),
        this.pool.query(
          `SELECT * FROM judicial_information_request WHERE judicial_case_id = $1 ORDER BY created_at DESC`,
          [row.id],
        ),
        this.pool.query(
          `SELECT * FROM judicial_decision WHERE judicial_case_id = $1 ORDER BY issued_date DESC, created_at DESC`,
          [row.id],
        ),
        this.pool.query(
          `SELECT * FROM judicial_appeal WHERE judicial_case_id = $1 ORDER BY filed_date DESC`,
          [row.id],
        ),
        this.pool.query(
          `SELECT * FROM judicial_instruction WHERE judicial_case_id = $1 ORDER BY issued_at DESC`,
          [row.id],
        ),
        this.pool.query(
          `SELECT e.id, e.reference, e.category, e.title, e.status, e.created_at,
                  d.sha256_hash, d.original_filename
           FROM evidence_record e
           JOIN document d ON d.id = e.document_id
           WHERE e.judicial_case_id = $1
           ORDER BY e.created_at DESC`,
          [row.id],
        ),
      ]);
    return {
      ...mapCase(row),
      events: events.rows,
      hearings: hearings.rows,
      informationRequests: infoRequests.rows,
      decisions: decisions.rows,
      appeals: appeals.rows,
      instructions: instructions.rows,
      evidence: evidence.rows,
    };
  }

  async createReferral(
    user: NgelpPrincipal,
    input: CreateJudicialReferralDto,
    correlationId?: string,
  ) {
    if (!REFER_ROLES.has(user.role) && !this.has(user, "judicial:refer")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized officer may record a court referral.",
      });
    }
    const { global, institutionId } = this.scope(user);
    if (!UUID_REGEX.test(input.guaranteeId)) {
      throw new BadRequestException({
        code: "INVALID_GUARANTEE_ID",
        detail: "A valid guarantee id is required.",
      });
    }

    const guarantee = await this.pool.query<{
      id: string;
      issuer_institution_id: string;
      applicant_institution_id: string | null;
      beneficiary_institution_id: string | null;
      reference: string;
    }>(
      `SELECT id, issuer_institution_id, applicant_institution_id,
              beneficiary_institution_id, reference
       FROM guarantee
       WHERE id = $1 AND ($2::boolean OR issuer_institution_id = $3)
       LIMIT 1`,
      [input.guaranteeId, global, institutionId],
    );
    const guaranteeRow = guarantee.rows[0];
    if (!guaranteeRow) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The guarantee is outside your institution scope.",
      });
    }
    if (input.disputeId) {
      const dispute = await this.pool.query(
        "SELECT id FROM dispute WHERE id = $1 AND guarantee_id = $2 LIMIT 1",
        [input.disputeId, input.guaranteeId],
      );
      if (!dispute.rows[0]) {
        throw new BadRequestException({
          code: "DISPUTE_LINK_MISMATCH",
          detail: "Dispute does not belong to the selected guarantee.",
        });
      }
    }
    if (input.claimId) {
      const claim = await this.pool.query(
        "SELECT id FROM claim WHERE id = $1 AND guarantee_id = $2 LIMIT 1",
        [input.claimId, input.guaranteeId],
      );
      if (!claim.rows[0]) {
        throw new BadRequestException({
          code: "CLAIM_LINK_MISMATCH",
          detail: "Claim does not belong to the selected guarantee.",
        });
      }
    }

    let courtInstitutionId: string | null = null;
    let courtName = input.courtName?.trim() ?? "";
    let courtLevel: string | null = null;
    let integrationMode = "MANUAL";
    if (input.courtInstitutionId) {
      if (!UUID_REGEX.test(input.courtInstitutionId)) {
        throw new BadRequestException({
          code: "INVALID_COURT_ID",
          detail: "A valid court institution id is required.",
        });
      }
      const court = await this.pool.query<{
        id: string;
        legal_name: string;
        court_level: string | null;
        integration_mode: string | null;
      }>(
        `SELECT i.id, i.legal_name, cp.court_level, cp.integration_mode
         FROM institution i
         LEFT JOIN court_profile cp ON cp.institution_id = i.id
         WHERE i.id = $1 AND i.institution_type = 'COURT' AND i.status = 'ACTIVE'
         LIMIT 1`,
        [input.courtInstitutionId],
      );
      if (!court.rows[0]) {
        throw new BadRequestException({
          code: "COURT_NOT_AVAILABLE",
          detail: "Select an active court institution.",
        });
      }
      courtInstitutionId = court.rows[0].id;
      courtName = court.rows[0].legal_name;
      courtLevel = court.rows[0].court_level;
      integrationMode = court.rows[0].integration_mode ?? "MANUAL";
    }
    if (!courtName) {
      throw new BadRequestException({
        code: "COURT_REQUIRED",
        detail: "Select a registered court or provide the court name.",
      });
    }

    const result = await this.withTransaction(async (client) => {
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_judicial_case')::text AS seq",
      );
      const year = new Date().getFullYear();
      const reference = `JC-${year}-${seq.rows[0].seq.padStart(6, "0")}`;
      const status = courtInstitutionId ? "REFERRAL_SENT" : "REFERRED";
      const { rows } = await client.query<JudicialCaseRow>(
        `INSERT INTO judicial_case
           (reference, court_case_number, court_name, court_institution_id, court_level,
            case_type, guarantee_id, claim_id, dispute_id, issuer_institution_id,
            external_reference, filing_date, notes, status, source_channel, confidentiality,
            created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'NGELP_REFERRAL',$15,$16)
         RETURNING *`,
        [
          reference,
          input.courtCaseNumber?.trim() || null,
          courtName,
          courtInstitutionId,
          courtLevel,
          (input.caseType ?? "CIVIL").toUpperCase(),
          input.guaranteeId,
          input.claimId ?? null,
          input.disputeId ?? null,
          guaranteeRow.issuer_institution_id,
          input.externalReference?.trim() || null,
          input.filingDate ?? null,
          input.notes?.trim() || null,
          status,
          (input.confidentiality ?? "RESTRICTED").toUpperCase(),
          user.sub,
        ],
      );
      const created = rows[0];

      if (input.disputeId) {
        const prior = await client.query<{ status: string }>(
          "SELECT status FROM dispute WHERE id = $1 FOR UPDATE",
          [input.disputeId],
        );
        const priorStatus = prior.rows[0]?.status ?? "OPEN";
        await client.query(
          `UPDATE dispute
           SET judicial_case_id = $2, court_referred_at = now(), status = 'COURT_REFERRED',
               updated_at = now()
           WHERE id = $1`,
          [input.disputeId, created.id],
        );
        await client.query(
          `INSERT INTO dispute_status_history
             (dispute_id, from_status, to_status, actor_user_id, reason)
           VALUES ($1,$2,'COURT_REFERRED',$3,$4)`,
          [input.disputeId, priorStatus, user.sub, `Referred to ${courtName}`],
        );
      }

      if (input.createLegalHold !== false) {
        const existing = await client.query(
          `SELECT id FROM legal_hold
           WHERE guarantee_id = $1
             AND status = ANY($2::text[])
           LIMIT 1`,
          [
            input.guaranteeId,
            ["DRAFT", "PENDING_APPROVAL", "ACTIVE", "UNDER_REVIEW", "RELEASE_REQUESTED"],
          ],
        );
        if (!existing.rows[0]) {
          const holdSeq = await client.query<{ seq: string }>(
            "SELECT nextval('seq_legal_hold')::text AS seq",
          );
          const holdRef = `LH-${year}-${holdSeq.rows[0].seq.padStart(6, "0")}`;
          const hold = await client.query<{ id: string }>(
            `INSERT INTO legal_hold
               (reference, guarantee_id, claim_id, dispute_id, judicial_case_id,
                issuer_institution_id, reason, hold_type, requesting_authority,
                authority_reference, requested_by_user_id, approved_by_user_id,
                effective_date, status, approved_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'COURT_ORDER',$8,$9,$10,$10,CURRENT_DATE,'ACTIVE',now())
             RETURNING id`,
            [
              holdRef,
              input.guaranteeId,
              input.claimId ?? null,
              input.disputeId ?? null,
              created.id,
              guaranteeRow.issuer_institution_id,
              `Court referral preservation hold: ${courtName}`,
              courtName,
              reference,
              user.sub,
            ],
          );
          await client.query(
            `INSERT INTO legal_hold_event
               (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
             VALUES ($1,'ACTIVATED',NULL,'ACTIVE',$2,$3)`,
            [hold.rows[0].id, user.sub, `Activated by court referral ${reference}`],
          );
          if (input.disputeId) {
            await client.query(
              "UPDATE dispute SET legal_hold_id = $2 WHERE id = $1",
              [input.disputeId, hold.rows[0].id],
            );
          }
          await this.audit.record(
            {
              actorEmail: user.email,
              actorUserId: user.sub,
              institutionId: guaranteeRow.issuer_institution_id,
              action: "LEGAL_HOLD_ACTIVATED_BY_COURT_REFERRAL",
              entityType: "legal_hold",
              entityId: hold.rows[0].id,
              detail: `${holdRef} activated for ${reference}`,
              resultingState: "ACTIVE",
              correlationId,
            },
            client,
          );
        }
      }

      await this.recordEvent(
        client,
        created,
        user,
        "REFERRAL_RECORDED",
        null,
        status,
        `Court referral ${reference} recorded for ${courtName}`,
        { guaranteeReference: guaranteeRow.reference, integrationMode },
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: guaranteeRow.issuer_institution_id,
          action: "JUDICIAL_CASE_REFERRED",
          entityType: "judicial_case",
          entityId: created.id,
          detail: `${reference} referred to ${courtName} (${integrationMode})`,
          resultingState: status,
          correlationId,
        },
        client,
      );
      return { created, reference, integrationMode };
    });

    const notifyInstitutionId =
      courtInstitutionId ?? guaranteeRow.issuer_institution_id;
    await this.notifications.emitForInstitution(notifyInstitutionId, {
      category: "workflow",
      title: "Court referral recorded",
      message: `${result.reference} was recorded for ${courtName}. Court integration mode: ${result.integrationMode}.`,
      href: courtInstitutionId ? `/court/cases/${result.created.id}` : `/bank/legal-holds`,
      entityType: "judicial_case",
      entityId: result.created.id,
    });
    return this.get(user, result.created.id);
  }

  async accept(
    user: NgelpPrincipal,
    idOrRef: string,
    input: AcceptJudicialCaseDto,
    correlationId?: string,
  ) {
    const existing = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, existing);
    if (!COURT_MANAGE_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your court role cannot accept a referral.",
      });
    }
    if (!["REFERRAL_SENT", "REFERRED", "ACKNOWLEDGED"].includes(existing.status)) {
      throw new ConflictException({
        code: "CASE_ALREADY_ACCEPTED",
        detail: `The case is ${existing.status} and cannot be accepted again.`,
      });
    }
    const updated = await this.withTransaction(async (client) => {
      const row = await this.loadCase(user, existing.id, client);
      const next = await this.transition(client, row, "COURT_ACCEPTED", {
        courtCaseNumber: input.courtCaseNumber?.trim() || null,
        notes: input.notes?.trim() || null,
        acceptedAt: true,
      });
      await this.recordEvent(
        client,
        row,
        user,
        "COURT_ACCEPTED",
        row.status,
        "COURT_ACCEPTED",
        `Court accepted the referral${input.courtCaseNumber ? ` as ${input.courtCaseNumber}` : ""}`,
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_CASE_ACCEPTED",
          entityType: "judicial_case",
          entityId: row.id,
          detail: `${row.reference} accepted by ${row.court_name}`,
          previousState: row.status,
          resultingState: "COURT_ACCEPTED",
          correlationId,
        },
        client,
      );
      return next;
    });
    await this.notifications.emitForInstitution(existing.issuer_institution_id, {
      category: "workflow",
      title: "Court accepted referral",
      message: `${existing.reference} was accepted by ${existing.court_name}.`,
      href: `/bank/legal-holds`,
      entityType: "judicial_case",
      entityId: existing.id,
    });
    return this.get(user, updated.id);
  }

  async linkCase(
    user: NgelpPrincipal,
    idOrRef: string,
    input: LinkCourtCaseDto,
    correlationId?: string,
  ) {
    const existing = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, existing);
    if (!COURT_MANAGE_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your court role cannot link a court case number.",
      });
    }
    const updated = await this.withTransaction(async (client) => {
      const row = await this.loadCase(user, existing.id, client);
      const next = await this.transition(client, row, "CASE_LINKED", {
        courtCaseNumber: input.courtCaseNumber.trim(),
        notes: input.notes?.trim() || null,
        caseLinkedAt: true,
      });
      await this.recordEvent(
        client,
        row,
        user,
        "COURT_CASE_LINKED",
        row.status,
        "CASE_LINKED",
        `Court case number ${input.courtCaseNumber.trim()} linked`,
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_CASE_LINKED",
          entityType: "judicial_case",
          entityId: row.id,
          detail: `${row.reference} linked to court case ${input.courtCaseNumber.trim()}`,
          previousState: row.status,
          resultingState: "CASE_LINKED",
          correlationId,
        },
        client,
      );
      return next;
    });
    return this.get(user, updated.id);
  }

  async update(
    user: NgelpPrincipal,
    idOrRef: string,
    input: UpdateJudicialCaseDto,
    correlationId?: string,
  ) {
    const existing = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, existing);
    if (!COURT_MANAGE_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized court officer may update a judicial case.",
      });
    }
    const updated = await this.withTransaction(async (client) => {
      const row = await this.loadCase(user, existing.id, client);
      const target = input.status ?? row.status;
      const next = await this.transition(client, row, target, {
        courtCaseNumber: input.courtCaseNumber?.trim() || null,
        externalReference: input.externalReference?.trim() || null,
        notes: input.notes?.trim() || null,
        closedAt: target === "CLOSED",
        closureReason: target === "CLOSED" ? input.reason?.trim() || null : null,
      });
      await this.recordEvent(
        client,
        row,
        user,
        target === "CLOSED" ? "CASE_CLOSED" : "CASE_UPDATED",
        row.status,
        target,
        input.reason?.trim() || `Case updated to ${target}`,
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_CASE_UPDATED",
          entityType: "judicial_case",
          entityId: row.id,
          detail: `Updated court case ${row.reference} to ${target}`,
          previousState: row.status,
          resultingState: target,
          correlationId,
        },
        client,
      );
      return next;
    });
    return this.get(user, updated.id);
  }

  async assign(
    user: NgelpPrincipal,
    idOrRef: string,
    input: AssignJudicialCaseDto,
    correlationId?: string,
  ) {
    const existing = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, existing);
    if (!COURT_MANAGE_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your court role cannot assign this case.",
      });
    }
    for (const userId of [input.assignedJudgeUserId, input.courtClerkUserId]) {
      if (!userId) continue;
      if (!UUID_REGEX.test(userId)) {
        throw new BadRequestException({
          code: "INVALID_USER_ID",
          detail: "A valid court user id is required.",
        });
      }
      const member = await this.pool.query(
        `SELECT 1 FROM platform_user
         WHERE id = $1 AND institution_id = $2 AND status = 'ACTIVE'
         LIMIT 1`,
        [userId, existing.court_institution_id],
      );
      if (!member.rows[0]) {
        throw new BadRequestException({
          code: "COURT_USER_MISMATCH",
          detail: "The selected user does not belong to this court institution.",
        });
      }
    }
    await this.withTransaction(async (client) => {
      const row = await this.loadCase(user, existing.id, client);
      await client.query(
        `UPDATE judicial_case
         SET assigned_judge_user_id = COALESCE($2, assigned_judge_user_id),
             court_clerk_user_id = COALESCE($3, court_clerk_user_id),
             updated_at = now()
         WHERE id = $1`,
        [
          row.id,
          input.assignedJudgeUserId ?? null,
          input.courtClerkUserId ?? null,
        ],
      );
      await this.recordEvent(
        client,
        row,
        user,
        "CASE_ASSIGNED",
        row.status,
        row.status,
        "Court case assignment updated",
        {
          assignedJudgeUserId: input.assignedJudgeUserId ?? null,
          courtClerkUserId: input.courtClerkUserId ?? null,
        },
        correlationId,
      );
    });
    return this.get(user, existing.id);
  }

  async createHearing(
    user: NgelpPrincipal,
    idOrRef: string,
    input: CreateHearingDto,
    correlationId?: string,
  ) {
    const existing = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, existing);
    if (!COURT_MANAGE_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your court role cannot schedule a hearing.",
      });
    }
    const scheduledAt = new Date(input.scheduledAt);
    if (Number.isNaN(scheduledAt.getTime())) {
      throw new BadRequestException({
        code: "INVALID_HEARING_DATE",
        detail: "A valid hearing date and time is required.",
      });
    }
    return this.withTransaction(async (client) => {
      const row = await this.loadCase(user, existing.id, client);
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_judicial_hearing')::text AS seq",
      );
      const reference = `HRG-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const inserted = await client.query(
        `INSERT INTO judicial_hearing
           (reference, judicial_case_id, hearing_type, scheduled_at, location,
            judge_user_id, notes, created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING *`,
        [
          reference,
          row.id,
          (input.hearingType ?? "HEARING").toUpperCase(),
          scheduledAt.toISOString(),
          input.location?.trim() || null,
          input.judgeUserId ?? null,
          input.notes?.trim() || null,
          user.sub,
        ],
      );
      if (["CASE_LINKED", "JUDICIAL_REVIEW", "INFORMATION_REQUESTED"].includes(row.status)) {
        await this.transition(client, row, "HEARINGS");
      }
      await this.recordEvent(
        client,
        row,
        user,
        "HEARING_SCHEDULED",
        row.status,
        row.status === "HEARINGS" ? row.status : "HEARINGS",
        `Hearing ${reference} scheduled for ${scheduledAt.toISOString()}`,
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_HEARING_SCHEDULED",
          entityType: "judicial_hearing",
          entityId: inserted.rows[0].id,
          detail: `${reference} for case ${row.reference}`,
          correlationId,
        },
        client,
      );
      return inserted.rows[0];
    });
  }

  async updateHearing(
    user: NgelpPrincipal,
    hearingId: string,
    input: UpdateHearingDto,
    correlationId?: string,
  ) {
    const hearing = await this.pool.query<{ judicial_case_id: string }>(
      "SELECT judicial_case_id FROM judicial_hearing WHERE id = $1 LIMIT 1",
      [hearingId],
    );
    if (!hearing.rows[0]) {
      throw new NotFoundException({ code: "HEARING_NOT_FOUND", detail: "Hearing not found." });
    }
    const existing = await this.loadCase(user, hearing.rows[0].judicial_case_id);
    this.assertCourtOwnership(user, existing);
    if (!COURT_MANAGE_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({ code: "FORBIDDEN", detail: "Your court role cannot update a hearing." });
    }
    const { rows } = await this.pool.query(
      `UPDATE judicial_hearing
       SET status = COALESCE($2, status),
           outcome = COALESCE($3, outcome),
           next_hearing_at = COALESCE($4, next_hearing_at),
           notes = COALESCE($5, notes),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        hearingId,
        input.status ?? null,
        input.outcome?.trim() || null,
        input.nextHearingAt ?? null,
        input.notes?.trim() || null,
      ],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "JUDICIAL_HEARING_UPDATED",
      entityType: "judicial_hearing",
      entityId: hearingId,
      detail: `Hearing updated${input.status ? ` to ${input.status}` : ""}`,
      correlationId,
    });
    return rows[0];
  }

  async createInformationRequest(
    user: NgelpPrincipal,
    idOrRef: string,
    input: CreateInformationRequestDto,
    correlationId?: string,
  ) {
    const existing = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, existing);
    if (!COURT_MANAGE_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your court role cannot raise an information request.",
      });
    }
    return this.withTransaction(async (client) => {
      const row = await this.loadCase(user, existing.id, client);
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_judicial_info_request')::text AS seq",
      );
      const reference = `JIR-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const inserted = await client.query(
        `INSERT INTO judicial_information_request
           (reference, judicial_case_id, direction, subject, body, requested_by_user_id,
            due_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'OPEN')
         RETURNING *`,
        [
          reference,
          row.id,
          input.direction ?? "COURT_TO_PARTY",
          input.subject.trim(),
          input.body.trim(),
          user.sub,
          input.dueDate ?? null,
        ],
      );
      if (["CASE_LINKED", "JUDICIAL_REVIEW"].includes(row.status)) {
        await this.transition(client, row, "INFORMATION_REQUESTED");
      }
      await this.recordEvent(
        client,
        row,
        user,
        "INFORMATION_REQUESTED",
        row.status,
        row.status === "INFORMATION_REQUESTED" ? row.status : "INFORMATION_REQUESTED",
        `${reference}: ${input.subject.trim()}`,
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_INFORMATION_REQUESTED",
          entityType: "judicial_information_request",
          entityId: inserted.rows[0].id,
          detail: `${reference} on case ${row.reference}`,
          correlationId,
        },
        client,
      );
      await this.notifications.emitForInstitution(row.issuer_institution_id, {
        category: "workflow",
        title: "Court information request",
        message: `${reference} on case ${row.reference}: ${input.subject.trim()}`,
        href: `/bank/legal-holds`,
        entityType: "judicial_information_request",
        entityId: inserted.rows[0].id,
      }, client);
      return inserted.rows[0];
    });
  }

  async respondInformationRequest(
    user: NgelpPrincipal,
    requestId: string,
    input: RespondInformationRequestDto,
    correlationId?: string,
  ) {
    const request = await this.pool.query<{
      judicial_case_id: string;
      status: string;
      issuer_institution_id: string;
    }>(
      `SELECT jir.judicial_case_id, jir.status, jc.issuer_institution_id
       FROM judicial_information_request jir
       JOIN judicial_case jc ON jc.id = jir.judicial_case_id
       WHERE jir.id = $1 LIMIT 1`,
      [requestId],
    );
    const row = request.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "INFORMATION_REQUEST_NOT_FOUND",
        detail: "Information request not found.",
      });
    }
    if (!GLOBAL_ROLES.has(user.role) && user.institutionId !== row.issuer_institution_id) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Only the issuing institution may respond to this court request.",
      });
    }
    if (!["OPEN", "OVERDUE"].includes(row.status)) {
      throw new ConflictException({
        code: "INFORMATION_REQUEST_CLOSED",
        detail: `The request is ${row.status} and cannot be answered again.`,
      });
    }
    const { rows } = await this.pool.query(
      `UPDATE judicial_information_request
       SET response = $2, responded_by_user_id = $3, responded_at = now(),
           status = 'RESPONDED', updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [requestId, input.response.trim(), user.sub],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "JUDICIAL_INFORMATION_RESPONDED",
      entityType: "judicial_information_request",
      entityId: requestId,
      detail: "Response submitted to the court",
      correlationId,
    });
    const caseRow = await this.pool.query<{ court_institution_id: string | null }>(
      "SELECT court_institution_id FROM judicial_case WHERE id = $1",
      [row.judicial_case_id],
    );
    if (caseRow.rows[0]?.court_institution_id) {
      await this.notifications.emitForInstitution(caseRow.rows[0].court_institution_id, {
        category: "workflow",
        title: "Court information response received",
        message: "The issuing institution responded to a court information request.",
        href: `/court/cases/${row.judicial_case_id}`,
        entityType: "judicial_information_request",
        entityId: requestId,
      });
    }
    return rows[0];
  }

  async recordDecision(
    user: NgelpPrincipal,
    idOrRef: string,
    input: RecordJudicialDecisionDto,
    correlationId?: string,
  ) {
    const existing = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, existing);
    if (!COURT_DECISION_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only a judge or court administrator may record a judicial decision.",
      });
    }
    const issuedDate = input.issuedDate.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issuedDate)) {
      throw new BadRequestException({
        code: "INVALID_ISSUED_DATE",
        detail: "issuedDate must be an ISO date (YYYY-MM-DD).",
      });
    }
    let documentHash: string | null = input.documentHash?.trim().toLowerCase() ?? null;
    if (input.documentId) {
      const doc = await this.pool.query<{ sha256_hash: string }>(
        "SELECT sha256_hash FROM document WHERE id = $1 LIMIT 1",
        [input.documentId],
      );
      if (!doc.rows[0]) {
        throw new BadRequestException({
          code: "DECISION_DOCUMENT_NOT_FOUND",
          detail: "The decision document was not found.",
        });
      }
      if (documentHash && documentHash !== doc.rows[0].sha256_hash.toLowerCase()) {
        throw new ConflictException({
          code: "DECISION_DOCUMENT_HASH_MISMATCH",
          detail: "The provided document hash does not match the stored document.",
        });
      }
      documentHash = doc.rows[0].sha256_hash;
    }
    return this.withTransaction(async (client) => {
      const row = await this.loadCase(user, existing.id, client);
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_judicial_decision')::text AS seq",
      );
      const reference = `JD-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const inserted = await client.query(
        `INSERT INTO judicial_decision
           (reference, judicial_case_id, external_decision_ref, decision_type, title,
            summary, full_text, issued_date, document_id, document_hash,
            operational_action, is_final, appealable, appeal_deadline, created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING *`,
        [
          reference,
          row.id,
          input.externalDecisionRef?.trim() || null,
          (input.decisionType ?? "ORDER").toUpperCase(),
          input.title.trim(),
          input.summary.trim(),
          input.fullText?.trim() || null,
          issuedDate,
          input.documentId ?? null,
          documentHash,
          input.operationalAction ?? "NONE",
          input.isFinal ?? false,
          input.appealable ?? true,
          input.appealDeadline ?? null,
          user.sub,
        ],
      );
      await this.transition(client, row, "DECISION_ISSUED", {
        decisionStatus: "ISSUED",
        authenticationStatus: "PENDING",
      });
      await this.recordEvent(
        client,
        row,
        user,
        "DECISION_RECORDED",
        row.status,
        "DECISION_ISSUED",
        `${reference} recorded: ${input.title.trim()}`,
        { operationalAction: input.operationalAction ?? "NONE", documentHash },
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_DECISION_RECORDED",
          entityType: "judicial_decision",
          entityId: inserted.rows[0].id,
          detail: `${reference} on case ${row.reference}`,
          resultingState: "DECISION_ISSUED",
          correlationId,
        },
        client,
      );
      return inserted.rows[0];
    });
  }

  async authenticateDecision(
    user: NgelpPrincipal,
    decisionId: string,
    input: AuthenticateJudicialDecisionDto,
    correlationId?: string,
  ) {
    const decision = await this.pool.query<{
      id: string;
      reference: string;
      judicial_case_id: string;
      document_hash: string | null;
      authentication_status: string;
      created_by_user_id: string;
    }>(
      `SELECT id, reference, judicial_case_id, document_hash, authentication_status, created_by_user_id
       FROM judicial_decision WHERE id = $1 LIMIT 1`,
      [decisionId],
    );
    const row = decision.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "DECISION_NOT_FOUND",
        detail: "Judicial decision not found.",
      });
    }
    const caseRow = await this.loadCase(user, row.judicial_case_id);
    this.assertCourtOwnership(user, caseRow);
    if (!COURT_AUTH_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "COURT_AUTHORITY_REQUIRED",
        detail: "Only a judge or court administrator may authenticate a decision.",
      });
    }
    if (!["PENDING", "INDETERMINATE"].includes(row.authentication_status)) {
      throw new ConflictException({
        code: "DECISION_ALREADY_AUTHENTICATED",
        detail: `The decision is already ${row.authentication_status}.`,
      });
    }
    if (row.created_by_user_id === user.sub && user.role !== "COURT_ADMIN" && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "SEPARATION_OF_DUTIES_VIOLATION",
        detail: "The recording officer cannot authenticate their own decision.",
      });
    }

    let outcome = input.decision;
    let reason = input.notes?.trim() || "";
    if (outcome === "AUTHENTICATE") {
      const method = input.authenticationMethod ?? "MANUAL_SIGNED_ORDER";
      if (method === "COURT_API_SIGNATURE" || method === "COURT_REGISTRY_VERIFICATION") {
        if (!input.evidenceReference?.trim()) {
          outcome = "INDETERMINATE";
          reason = "No verification evidence was supplied for the stated authentication method.";
        }
      }
      if (row.document_hash) {
        const supplied = input.documentHash?.trim().toLowerCase();
        if (!supplied || supplied !== row.document_hash.toLowerCase()) {
          outcome = "REJECT";
          reason = "Decision document hash does not match the recorded decision digest.";
        }
      } else if (!input.evidenceReference?.trim() && !reason) {
        outcome = "INDETERMINATE";
        reason = "No signed-order evidence reference or document digest was supplied.";
      }
    }

    const authenticationStatus =
      outcome === "AUTHENTICATE"
        ? "AUTHENTICATED"
        : outcome === "REJECT"
          ? "REJECTED"
          : "INDETERMINATE";
    const evidence = {
      method: input.authenticationMethod ?? "MANUAL_SIGNED_ORDER",
      evidenceReference: input.evidenceReference?.trim() || null,
      suppliedHash: input.documentHash?.trim() || null,
      recordedHash: row.document_hash,
      outcome,
      notes: reason,
      authenticatedBy: user.email,
      authenticatedAt: new Date().toISOString(),
      source: "COURT_PORTAL",
    };

    const result = await this.withTransaction(async (client) => {
      const updated = await client.query(
        `UPDATE judicial_decision
         SET authentication_status = $2,
             authentication_method = $3,
             verified_by_user_id = $4,
             verified_at = now(),
             verification_evidence = $5::jsonb,
             verification_notes = $6,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
          row.id,
          authenticationStatus,
          input.authenticationMethod ?? "MANUAL_SIGNED_ORDER",
          user.sub,
          JSON.stringify(evidence),
          reason || null,
        ],
      );
      const targetCaseStatus = authenticationStatus === "AUTHENTICATED" ? "DECISION_AUTHENTICATED" : caseRow.status;
      const caseUpdate = await this.transition(client, caseRow, targetCaseStatus, {
        authenticationStatus,
        decisionStatus: authenticationStatus === "AUTHENTICATED" ? "AUTHENTICATED" : "ISSUED",
      });
      await this.recordEvent(
        client,
        caseRow,
        user,
        `DECISION_${authenticationStatus}`,
        caseRow.status,
        caseUpdate.status,
        `${row.reference}: ${authenticationStatus}${reason ? ` - ${reason}` : ""}`,
        { decisionId: row.id, evidence },
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action:
            authenticationStatus === "AUTHENTICATED"
              ? "JUDICIAL_DECISION_AUTHENTICATED"
              : "JUDICIAL_DECISION_REJECTED_AUTHENTICATION",
          entityType: "judicial_decision",
          entityId: row.id,
          detail: `${row.reference} authentication ${authenticationStatus}`,
          previousState: row.authentication_status,
          resultingState: authenticationStatus,
          correlationId,
        },
        client,
      );
      return updated.rows[0];
    });

    if (authenticationStatus !== "AUTHENTICATED") {
      await this.notifications.emitForInstitution(caseRow.issuer_institution_id, {
        category: "security",
        title: "Court decision could not be authenticated",
        message: `${row.reference} is ${authenticationStatus}. No operational action was applied.`,
        href: `/court/cases/${caseRow.id}`,
        entityType: "judicial_decision",
        entityId: row.id,
      });
    }
    return result;
  }

  async authorizeAction(
    user: NgelpPrincipal,
    decisionId: string,
    input: AuthorizeJudicialActionDto,
    correlationId?: string,
  ) {
    const decision = await this.pool.query<{
      id: string;
      reference: string;
      judicial_case_id: string;
      authentication_status: string;
      operational_action: string;
      action_status: string;
    }>(
      `SELECT id, reference, judicial_case_id, authentication_status, operational_action, action_status
       FROM judicial_decision WHERE id = $1 LIMIT 1`,
      [decisionId],
    );
    const row = decision.rows[0];
    if (!row) {
      throw new NotFoundException({ code: "DECISION_NOT_FOUND", detail: "Judicial decision not found." });
    }
    const caseRow = await this.loadCase(user, row.judicial_case_id);
    this.assertCourtOwnership(user, caseRow);
    if (!COURT_AUTH_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "COURT_AUTHORITY_REQUIRED",
        detail: "Only a judge or court administrator may authorize a mapped action.",
      });
    }
    if (row.authentication_status !== "AUTHENTICATED") {
      throw new ConflictException({
        code: "DECISION_NOT_AUTHENTICATED",
        detail: "Only an authenticated decision can authorize an operational action.",
      });
    }
    if (row.action_status !== "NOT_AUTHORIZED") {
      throw new ConflictException({
        code: "ACTION_ALREADY_AUTHORIZED",
        detail: `The operational action is already ${row.action_status}.`,
      });
    }
    if (input.operationalAction === "NONE") {
      throw new BadRequestException({
        code: "NO_OPERATIONAL_ACTION",
        detail: "Select a mapped operational action.",
      });
    }

    return this.withTransaction(async (client) => {
      let applied = false;
      let instructionId: string | null = null;
      if (input.operationalAction === "MAINTAIN_LEGAL_HOLD") {
        const active = await client.query(
          `SELECT id FROM legal_hold
           WHERE guarantee_id = $1 AND status = ANY($2::text[]) LIMIT 1`,
          [caseRow.guarantee_id, ["ACTIVE", "UNDER_REVIEW", "RELEASE_REQUESTED"]],
        );
        if (!active.rows[0]) {
          const seq = await client.query<{ seq: string }>(
            "SELECT nextval('seq_legal_hold')::text AS seq",
          );
          const holdRef = `LH-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
          const hold = await client.query<{ id: string }>(
            `INSERT INTO legal_hold
               (reference, guarantee_id, claim_id, dispute_id, judicial_case_id,
                issuer_institution_id, reason, hold_type, requesting_authority,
                authority_reference, requested_by_user_id, approved_by_user_id,
                effective_date, status, approved_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'COURT_ORDER',$8,$9,$10,$10,CURRENT_DATE,'ACTIVE',now())
             RETURNING id`,
            [
              holdRef,
              caseRow.guarantee_id,
              caseRow.claim_id,
              caseRow.dispute_id,
              caseRow.id,
              caseRow.issuer_institution_id,
              `Maintained by authenticated court decision ${row.reference}`,
              caseRow.court_name,
              row.reference,
              user.sub,
            ],
          );
          instructionId = hold.rows[0].id;
          await client.query(
            `INSERT INTO legal_hold_event
               (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
             VALUES ($1,'ACTIVATED',NULL,'ACTIVE',$2,$3)`,
            [hold.rows[0].id, user.sub, `Court decision ${row.reference}`],
          );
        }
        applied = true;
      } else if (input.operationalAction === "RELEASE_LEGAL_HOLD") {
        const holds = await client.query<{ id: string; status: string }>(
          `SELECT id, status FROM legal_hold
           WHERE guarantee_id = $1 AND status = ANY($2::text[])
           FOR UPDATE`,
          [caseRow.guarantee_id, ["ACTIVE", "UNDER_REVIEW", "PENDING_APPROVAL", "RELEASE_REQUESTED"]],
        );
        for (const hold of holds.rows) {
          await client.query(
            `UPDATE legal_hold
             SET status = 'RELEASE_REQUESTED', release_requested_at = now(),
                 release_requested_by = $2, release_reason = $3, updated_at = now()
             WHERE id = $1`,
            [hold.id, user.sub, `Released by authenticated court decision ${row.reference}: ${input.reason}`],
          );
          await client.query(
            `INSERT INTO legal_hold_event
               (legal_hold_id, action, from_status, to_status, actor_user_id, reason)
             VALUES ($1,'RELEASE_REQUESTED',$2,'RELEASE_REQUESTED',$3,$4)`,
            [hold.id, hold.status, user.sub, input.reason],
          );
        }
        applied = holds.rows.length > 0;
      } else if (input.operationalAction === "SUSPEND_GUARANTEE") {
        await client.query(
          `UPDATE guarantee
           SET lifecycle_status = 'SUSPENDED_JUDICIAL', updated_at = now()
           WHERE id = $1`,
          [caseRow.guarantee_id],
        );
        await client.query(
          `INSERT INTO registry_event
             (guarantee_id, actor_user_id, actor_name, actor_role, event_type,
              from_registry_status, to_registry_status, summary, metadata, correlation_id)
           SELECT $1, $2, $3, $4, 'JUDICIAL_SUSPENSION', registry_status, registry_status,
                  $5, $6::jsonb, $7
           FROM guarantee WHERE id = $1`,
          [
            caseRow.guarantee_id,
            user.sub,
            user.email,
            user.role,
            `Guarantee suspended by authenticated court decision ${row.reference}`,
            JSON.stringify({ decisionId: row.id, reason: input.reason }),
            correlationId ?? null,
          ],
        );
        applied = true;
      } else if (input.operationalAction === "INSTRUCT_BANK") {
        applied = false;
      } else if (input.operationalAction === "CLOSE_CASE") {
        applied = true;
      }

      const updated = await client.query(
        `UPDATE judicial_decision
         SET operational_action = $2,
             action_status = $3,
             action_authorized_by = $4,
             action_authorized_at = now(),
             action_applied_at = CASE WHEN $5::boolean THEN now() ELSE NULL END,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
          row.id,
          input.operationalAction,
          applied ? "APPLIED" : "AUTHORIZED",
          user.sub,
          applied,
        ],
      );
      await this.recordEvent(
        client,
        caseRow,
        user,
        "DECISION_ACTION_AUTHORIZED",
        caseRow.status,
        caseRow.status,
        `${input.operationalAction}: ${input.reason}`,
        { decisionId: row.id, applied, linkedRecordId: instructionId },
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_ACTION_AUTHORIZED",
          entityType: "judicial_decision",
          entityId: row.id,
          detail: `${input.operationalAction} authorized on ${row.reference}: ${input.reason}`,
          correlationId,
        },
        client,
      );
      return updated.rows[0];
    });
  }

  async createInstruction(
    user: NgelpPrincipal,
    idOrRef: string,
    input: CreateJudicialInstructionDto,
    correlationId?: string,
  ) {
    const caseRow = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, caseRow);
    if (!COURT_AUTH_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "COURT_AUTHORITY_REQUIRED",
        detail: "Only an authorized court officer may issue a bank instruction.",
      });
    }
    const decision = await this.pool.query<{
      id: string;
      reference: string;
      operational_action: string;
      action_status: string;
      authentication_status: string;
    }>(
      `SELECT id, reference, operational_action, action_status, authentication_status
       FROM judicial_decision
       WHERE judicial_case_id = $1
       ORDER BY created_at DESC LIMIT 1`,
      [caseRow.id],
    );
    const decisionRow = decision.rows[0];
    if (!decisionRow) {
      throw new ConflictException({
        code: "AUTHENTICATED_DECISION_REQUIRED",
        detail: "A bank instruction requires an authenticated judicial decision.",
      });
    }
    if (decisionRow.authentication_status !== "AUTHENTICATED") {
      throw new ConflictException({
        code: "DECISION_NOT_AUTHENTICATED",
        detail: "The latest decision is not authenticated.",
      });
    }
    if (decisionRow.operational_action !== "INSTRUCT_BANK" || decisionRow.action_status !== "AUTHORIZED") {
      throw new ConflictException({
        code: "INSTRUCTION_NOT_AUTHORIZED",
        detail: "The authenticated decision has not authorized a bank instruction.",
      });
    }
    return this.withTransaction(async (client) => {
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_judicial_instruction')::text AS seq",
      );
      const reference = `JI-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const inserted = await client.query(
        `INSERT INTO judicial_instruction
           (reference, judicial_case_id, decision_id, issuer_institution_id,
            instruction_type, instruction_text, issuing_authority, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'ISSUED')
         RETURNING *`,
        [
          reference,
          caseRow.id,
          decisionRow.id,
          caseRow.issuer_institution_id,
          input.instructionType.trim().toUpperCase(),
          input.instructionText.trim(),
          input.issuingAuthority.trim(),
        ],
      );
      await this.transition(client, caseRow, "INSTRUCTION_ISSUED", {
        executionStatus: "INSTRUCTION_ISSUED",
      });
      await this.recordEvent(
        client,
        caseRow,
        user,
        "BANK_INSTRUCTION_ISSUED",
        caseRow.status,
        "INSTRUCTION_ISSUED",
        `${reference}: ${input.instructionType.trim()}`,
        { decisionId: decisionRow.id },
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_BANK_INSTRUCTION_ISSUED",
          entityType: "judicial_instruction",
          entityId: inserted.rows[0].id,
          detail: `${reference} for case ${caseRow.reference}`,
          correlationId,
        },
        client,
      );
      await this.notifications.emitForInstitution(caseRow.issuer_institution_id, {
        category: "workflow",
        title: "Court bank instruction issued",
        message: `${reference} requires bank acknowledgement.`,
        href: `/bank/instructions`,
        entityType: "judicial_instruction",
        entityId: inserted.rows[0].id,
      }, client);
      return inserted.rows[0];
    });
  }

  async acknowledgeInstruction(
    user: NgelpPrincipal,
    instructionId: string,
    input: AcknowledgeJudicialInstructionDto,
    correlationId?: string,
  ) {
    const instruction = await this.loadInstruction(user, instructionId);
    this.assertIssuerInstructionAccess(user, instruction.issuer_institution_id);
    if (instruction.status !== "ISSUED") {
      throw new ConflictException({
        code: "INSTRUCTION_NOT_ACKNOWLEDGEABLE",
        detail: `The instruction is ${instruction.status}.`,
      });
    }
    const { rows } = await this.pool.query(
      `UPDATE judicial_instruction
       SET status = 'ACKNOWLEDGED', acknowledged_by_user_id = $2,
           acknowledged_at = now(), execution_notes = COALESCE($3, execution_notes),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [instructionId, user.sub, input.notes?.trim() || null],
    );
    const caseRow = await this.loadCase(user, instruction.judicial_case_id);
    await this.withTransaction(async (client) => {
      await this.transition(client, caseRow, "BANK_ACKNOWLEDGED", {
        executionStatus: "BANK_ACKNOWLEDGED",
      });
      await this.recordEvent(
        client,
        caseRow,
        user,
        "BANK_INSTRUCTION_ACKNOWLEDGED",
        caseRow.status,
        "BANK_ACKNOWLEDGED",
        `${instruction.reference} acknowledged by the issuing bank`,
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_INSTRUCTION_ACKNOWLEDGED",
          entityType: "judicial_instruction",
          entityId: instructionId,
          detail: `${instruction.reference} acknowledged`,
          correlationId,
        },
        client,
      );
    });
    return rows[0];
  }

  async executeInstruction(
    user: NgelpPrincipal,
    instructionId: string,
    input: ExecuteJudicialInstructionDto,
    correlationId?: string,
  ) {
    const instruction = await this.loadInstruction(user, instructionId);
    this.assertIssuerInstructionAccess(user, instruction.issuer_institution_id);
    if (instruction.status !== "ACKNOWLEDGED") {
      throw new ConflictException({
        code: "INSTRUCTION_NOT_EXECUTABLE",
        detail: "Acknowledge the instruction before recording execution.",
      });
    }
    const { rows } = await this.pool.query(
      `UPDATE judicial_instruction
       SET status = 'EXECUTED', executed_by_user_id = $2, executed_at = now(),
           execution_notes = COALESCE($3, execution_notes), updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [instructionId, user.sub, input.notes?.trim() || input.executionReference?.trim() || null],
    );
    const caseRow = await this.loadCase(user, instruction.judicial_case_id);
    await this.withTransaction(async (client) => {
      await this.transition(client, caseRow, "EXECUTION_IN_PROGRESS", {
        executionStatus: "EXECUTED",
      });
      if (/RELEASE/i.test(instruction.instruction_type)) {
        await client.query(
          `UPDATE legal_hold
           SET status = 'RELEASED', released_at = now(), released_by_user_id = $2,
               release_reason = COALESCE(release_reason, $3), updated_at = now()
           WHERE guarantee_id = $1 AND status = 'RELEASE_REQUESTED'`,
          [
            caseRow.guarantee_id,
            user.sub,
            `Court instruction ${instruction.reference} executed`,
          ],
        );
      }
      await this.recordEvent(
        client,
        caseRow,
        user,
        "BANK_INSTRUCTION_EXECUTED",
        caseRow.status,
        "EXECUTION_IN_PROGRESS",
        `${instruction.reference} executed`,
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_INSTRUCTION_EXECUTED",
          entityType: "judicial_instruction",
          entityId: instructionId,
          detail: `${instruction.reference} execution recorded`,
          correlationId,
        },
        client,
      );
    });
    if (caseRow.court_institution_id) {
      await this.notifications.emitForInstitution(caseRow.court_institution_id, {
        category: "workflow",
        title: "Court instruction executed",
        message: `${instruction.reference} was executed by the issuing bank.`,
        href: `/court/cases/${caseRow.id}`,
        entityType: "judicial_instruction",
        entityId: instructionId,
      });
    }
    return rows[0];
  }

  async rejectInstruction(
    user: NgelpPrincipal,
    instructionId: string,
    input: RejectJudicialInstructionDto,
    correlationId?: string,
  ) {
    const instruction = await this.loadInstruction(user, instructionId);
    this.assertIssuerInstructionAccess(user, instruction.issuer_institution_id);
    if (!["ISSUED", "ACKNOWLEDGED"].includes(instruction.status)) {
      throw new ConflictException({
        code: "INSTRUCTION_NOT_REJECTABLE",
        detail: `The instruction is ${instruction.status}.`,
      });
    }
    const { rows } = await this.pool.query(
      `UPDATE judicial_instruction
       SET status = 'REJECTED', rejection_reason = $2, updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [instructionId, input.reason.trim()],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "JUDICIAL_INSTRUCTION_REJECTED",
      entityType: "judicial_instruction",
      entityId: instructionId,
      detail: input.reason.trim(),
      correlationId,
    });
    return rows[0];
  }

  private async loadInstruction(user: NgelpPrincipal, instructionId: string) {
    const { rows } = await this.pool.query<{
      id: string;
      reference: string;
      judicial_case_id: string;
      issuer_institution_id: string;
      status: string;
      instruction_type: string;
    }>(
      `SELECT id, reference, judicial_case_id, issuer_institution_id, status, instruction_type
       FROM judicial_instruction WHERE id = $1 LIMIT 1`,
      [instructionId],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "INSTRUCTION_NOT_FOUND",
        detail: "Court instruction not found.",
      });
    }
    if (
      !GLOBAL_ROLES.has(user.role) &&
      user.institutionId !== row.issuer_institution_id &&
      !this.isCourtRole(user.role)
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The instruction is outside your institution scope.",
      });
    }
    return row;
  }

  private assertIssuerInstructionAccess(user: NgelpPrincipal, issuerInstitutionId: string): void {
    if (GLOBAL_ROLES.has(user.role)) return;
    if (!ISSUER_ACK_ROLES.has(user.role) && !user.permissions?.includes("judicial:instruction_acknowledge")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized issuer officer may act on a court instruction.",
      });
    }
    if (user.institutionId !== issuerInstitutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The instruction belongs to another issuing institution.",
      });
    }
  }

  async fileAppeal(
    user: NgelpPrincipal,
    idOrRef: string,
    input: FileAppealDto,
    correlationId?: string,
  ) {
    const caseRow = await this.loadCase(user, idOrRef);
    const decision = await this.pool.query<{ id: string; authentication_status: string; appealable: boolean }>(
      "SELECT id, authentication_status, appealable FROM judicial_decision WHERE id = $1 AND judicial_case_id = $2 LIMIT 1",
      [input.decisionId, caseRow.id],
    );
    if (!decision.rows[0]) {
      throw new BadRequestException({
        code: "DECISION_LINK_MISMATCH",
        detail: "The decision does not belong to this case.",
      });
    }
    if (!decision.rows[0].appealable) {
      throw new ConflictException({ code: "DECISION_NOT_APPEALABLE", detail: "This decision is not appealable." });
    }
    if (decision.rows[0].authentication_status !== "AUTHENTICATED") {
      throw new ConflictException({
        code: "DECISION_NOT_AUTHENTICATED",
        detail: "Only an authenticated decision may be appealed.",
      });
    }
    return this.withTransaction(async (client) => {
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_judicial_appeal')::text AS seq",
      );
      const reference = `JA-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const inserted = await client.query(
        `INSERT INTO judicial_appeal
           (reference, judicial_case_id, decision_id, appeal_reference, filed_by_user_id,
            filed_by_party, filed_date, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING *`,
        [
          reference,
          caseRow.id,
          input.decisionId,
          input.appealReference?.trim() || null,
          user.sub,
          input.filedByParty.trim(),
          input.filedDate ?? new Date().toISOString().slice(0, 10),
          input.notes?.trim() || null,
        ],
      );
      await this.transition(client, caseRow, "APPEALED", {
        appealStatus: "FILED",
      });
      await this.recordEvent(
        client,
        caseRow,
        user,
        "APPEAL_FILED",
        caseRow.status,
        "APPEALED",
        `${reference} filed by ${input.filedByParty.trim()}`,
        { decisionId: input.decisionId },
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_APPEAL_FILED",
          entityType: "judicial_appeal",
          entityId: inserted.rows[0].id,
          detail: `${reference} on case ${caseRow.reference}`,
          correlationId,
        },
        client,
      );
      return inserted.rows[0];
    });
  }

  async decideAppeal(
    user: NgelpPrincipal,
    appealId: string,
    input: DecideAppealDto,
    correlationId?: string,
  ) {
    const appeal = await this.pool.query<{ judicial_case_id: string; status: string }>(
      "SELECT judicial_case_id, status FROM judicial_appeal WHERE id = $1 LIMIT 1",
      [appealId],
    );
    if (!appeal.rows[0]) {
      throw new NotFoundException({ code: "APPEAL_NOT_FOUND", detail: "Appeal not found." });
    }
    const caseRow = await this.loadCase(user, appeal.rows[0].judicial_case_id);
    this.assertCourtOwnership(user, caseRow);
    if (!COURT_DECISION_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({ code: "FORBIDDEN", detail: "Only a judge may decide an appeal." });
    }
    const { rows } = await this.pool.query(
      `UPDATE judicial_appeal
       SET status = $2, outcome = $3, decided_date = COALESCE($4, CURRENT_DATE), updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [appealId, input.status, input.outcome.trim(), input.decidedDate ?? null],
    );
    await this.withTransaction(async (client) => {
      await client.query(
        "UPDATE judicial_case SET appeal_status = $2, updated_at = now() WHERE id = $1",
        [caseRow.id, input.status],
      );
      await this.recordEvent(
        client,
        caseRow,
        user,
        "APPEAL_DECIDED",
        caseRow.status,
        caseRow.status,
        `Appeal ${input.status}: ${input.outcome.trim()}`,
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_APPEAL_DECIDED",
          entityType: "judicial_appeal",
          entityId: appealId,
          detail: `${input.status}: ${input.outcome.trim()}`,
          correlationId,
        },
        client,
      );
    });
    return rows[0];
  }

  async closeCase(
    user: NgelpPrincipal,
    idOrRef: string,
    input: CloseJudicialCaseDto,
    correlationId?: string,
  ) {
    const caseRow = await this.loadCase(user, idOrRef);
    this.assertCourtOwnership(user, caseRow);
    if (!COURT_MANAGE_ROLES.has(user.role) && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({ code: "FORBIDDEN", detail: "Your role cannot close this case." });
    }
    if (caseRow.status === "CLOSED") {
      throw new ConflictException({ code: "CASE_ALREADY_CLOSED", detail: "The case is already closed." });
    }
    return this.withTransaction(async (client) => {
      const row = await this.loadCase(user, caseRow.id, client);
      const updated = await this.transition(client, row, "CLOSED", {
        closureReason: input.reason.trim(),
        closedAt: true,
      });
      await this.recordEvent(
        client,
        row,
        user,
        "CASE_CLOSED",
        row.status,
        "CLOSED",
        input.reason.trim(),
        {},
        correlationId,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "JUDICIAL_CASE_CLOSED",
          entityType: "judicial_case",
          entityId: row.id,
          detail: `${row.reference} closed: ${input.reason.trim()}`,
          previousState: row.status,
          resultingState: "CLOSED",
          correlationId,
        },
        client,
      );
      await this.notifications.emitForInstitution(row.issuer_institution_id, {
        category: "workflow",
        title: "Court case closed",
        message: `${row.reference} (${row.court_case_number ?? "no court number"}) was closed.`,
        href: `/bank/legal-holds`,
        entityType: "judicial_case",
        entityId: row.id,
      }, client);
      return updated;
    });
  }

  async listEvidence(user: NgelpPrincipal, idOrRef: string) {
    const caseRow = await this.loadCase(user, idOrRef);
    const { rows } = await this.pool.query(
      `SELECT e.id, e.reference, e.category, e.title, e.description, e.status,
              e.retention_until, e.created_at, d.original_filename, d.sha256_hash,
              d.size_bytes, d.mime_type
       FROM evidence_record e
       JOIN document d ON d.id = e.document_id
       WHERE e.judicial_case_id = $1
       ORDER BY e.created_at DESC`,
      [caseRow.id],
    );
    await this.pool.query(
      `INSERT INTO evidence_access_log
         (evidence_id, document_id, actor_user_id, actor_institution_id, action, outcome, detail)
       SELECT e.id, e.document_id, $2, $3, 'COURT_CASE_VIEW', 'ALLOWED', $4
       FROM evidence_record e
       WHERE e.judicial_case_id = $1`,
      [
        caseRow.id,
        user.sub,
        user.institutionId,
        `Court case evidence index viewed for ${caseRow.reference}`,
      ],
    );
    return {
      caseId: caseRow.id,
      caseReference: caseRow.reference,
      content: rows,
      totalElements: rows.length,
    };
  }

  async dashboard(user: NgelpPrincipal) {
    const { global, institutionId } = this.scope(user);
    const scope = this.visibilitySql();
    const [byStatus, byCourt, pending, decisions, instructions] = await Promise.all([
      this.pool.query(
        `SELECT jc.status, count(*)::int AS count FROM judicial_case jc
         WHERE ${scope} GROUP BY jc.status`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT coalesce(ci.legal_name, jc.court_name) AS court, count(*)::int AS count
         FROM judicial_case jc
         LEFT JOIN institution ci ON ci.id = jc.court_institution_id
         WHERE ${scope}
         GROUP BY coalesce(ci.legal_name, jc.court_name)
         ORDER BY count DESC`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT count(*)::int AS count FROM judicial_information_request jir
         JOIN judicial_case jc ON jc.id = jir.judicial_case_id
         WHERE ${scope} AND jir.status IN ('OPEN','OVERDUE')`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT jd.authentication_status, count(*)::int AS count
         FROM judicial_decision jd
         JOIN judicial_case jc ON jc.id = jd.judicial_case_id
         WHERE ${scope} GROUP BY jd.authentication_status`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT ji.status, count(*)::int AS count
         FROM judicial_instruction ji
         JOIN judicial_case jc ON jc.id = ji.judicial_case_id
         WHERE ${scope} GROUP BY ji.status`,
        [global, institutionId],
      ),
    ]);
    return {
      casesByStatus: Object.fromEntries(byStatus.rows.map((r) => [r.status, r.count])),
      casesByCourt: byCourt.rows,
      openInformationRequests: pending.rows[0]?.count ?? 0,
      decisionsByAuthentication: Object.fromEntries(
        decisions.rows.map((r) => [r.authentication_status, r.count]),
      ),
      instructionsByStatus: Object.fromEntries(
        instructions.rows.map((r) => [r.status, r.count]),
      ),
      asOf: new Date().toISOString(),
    };
  }

  async listCourts(user: NgelpPrincipal) {
    if (!GLOBAL_ROLES.has(user.role) && !this.isCourtRole(user.role)) {
      throw new ForbiddenException({ code: "FORBIDDEN", detail: "Court directory access is restricted." });
    }
    const { rows } = await this.pool.query(
      `SELECT i.id AS institution_id, i.code, i.legal_name, i.status AS institution_status,
              cp.*
       FROM institution i
       LEFT JOIN court_profile cp ON cp.institution_id = i.id
       WHERE i.institution_type = 'COURT'
       ORDER BY i.legal_name ASC`,
    );
    return { content: rows, totalElements: rows.length };
  }

  async upsertCourtProfile(
    user: NgelpPrincipal,
    institutionId: string,
    input: UpsertCourtProfileDto,
    correlationId?: string,
  ) {
    if (!PLATFORM_MANAGE_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only a platform operator may configure a court profile.",
      });
    }
    const institution = await this.pool.query<{ id: string }>(
      "SELECT id FROM institution WHERE id = $1 AND institution_type = 'COURT' LIMIT 1",
      [institutionId],
    );
    if (!institution.rows[0]) {
      throw new BadRequestException({
        code: "COURT_INSTITUTION_NOT_FOUND",
        detail: "The institution is not a registered court.",
      });
    }
    const { rows } = await this.pool.query(
      `INSERT INTO court_profile
         (institution_id, court_code, court_level, jurisdiction, integration_mode,
          data_sharing_agreement_ref, contact_email, contact_phone, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (institution_id) DO UPDATE SET
         court_code = EXCLUDED.court_code,
         court_level = EXCLUDED.court_level,
         jurisdiction = EXCLUDED.jurisdiction,
         integration_mode = EXCLUDED.integration_mode,
         data_sharing_agreement_ref = EXCLUDED.data_sharing_agreement_ref,
         contact_email = EXCLUDED.contact_email,
         contact_phone = EXCLUDED.contact_phone,
         status = EXCLUDED.status,
         updated_at = now()
       RETURNING *`,
      [
        institutionId,
        input.courtCode.trim(),
        input.courtLevel,
        input.jurisdiction?.trim() || null,
        input.integrationMode ?? "MANUAL",
        input.dataSharingAgreementRef?.trim() || null,
        input.contactEmail?.trim() || null,
        input.contactPhone?.trim() || null,
        input.status ?? "ACTIVE",
      ],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "COURT_PROFILE_UPDATED",
      entityType: "court_profile",
      entityId: institutionId,
      detail: `${input.courtCode} (${input.integrationMode ?? "MANUAL"})`,
      correlationId,
    });
    return rows[0];
  }
}
