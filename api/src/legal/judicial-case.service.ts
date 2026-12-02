import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Pool } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import {
  CreateJudicialCaseDto,
  UpdateJudicialCaseDto,
} from "./legal.dto";

const GLOBAL_READ_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
]);
const REFER_ROLES = new Set([
  "ISSUER_APPROVER",
  "INSTITUTION_ADMIN",
  "PLATFORM_OPERATOR",
]);
const MANAGE_ROLES = new Set([
  "ISSUER_APPROVER",
  "INSTITUTION_ADMIN",
  "PLATFORM_OPERATOR",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface JudicialCaseRow {
  id: string;
  reference: string;
  court_case_number: string | null;
  court_name: string;
  case_type: string;
  guarantee_id: string;
  claim_id: string | null;
  dispute_id: string | null;
  issuer_institution_id: string;
  status: string;
  external_reference: string | null;
  filing_date: string | null;
  notes: string | null;
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
  guarantee_reference?: string | null;
  dispute_reference?: string | null;
  created_by_name?: string | null;
}

function mapCase(row: JudicialCaseRow) {
  return {
    id: row.id,
    reference: row.reference,
    courtCaseNumber: row.court_case_number,
    courtName: row.court_name,
    caseType: row.case_type,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference ?? null,
    claimId: row.claim_id,
    disputeId: row.dispute_id,
    disputeReference: row.dispute_reference ?? null,
    issuerInstitutionId: row.issuer_institution_id,
    status: row.status,
    externalReference: row.external_reference,
    filingDate: row.filing_date,
    notes: row.notes,
    createdByUserId: row.created_by_user_id,
    createdByName: row.created_by_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const CASE_SELECT = `
  SELECT jc.*, g.reference AS guarantee_reference,
         d.case_number AS dispute_reference, u.full_name AS created_by_name
  FROM judicial_case jc
  JOIN guarantee g ON g.id = jc.guarantee_id
  LEFT JOIN dispute d ON d.id = jc.dispute_id
  LEFT JOIN platform_user u ON u.id = jc.created_by_user_id
`;

@Injectable()
export class JudicialCaseService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  private scope(user: NgelpPrincipal): { global: boolean; institutionId: string } {
    const global = GLOBAL_READ_ROLES.has(user.role);
    if (!global && !user.institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An institution context is required.",
      });
    }
    return { global, institutionId: user.institutionId ?? "" };
  }

  async list(user: NgelpPrincipal, query: { disputeId?: string } = {}) {
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    const conditions = ["($1::boolean OR jc.issuer_institution_id = $2)"];
    if (query.disputeId) {
      values.push(query.disputeId);
      conditions.push(`jc.dispute_id = $${values.length}`);
    }
    const { rows } = await this.pool.query<JudicialCaseRow>(
      `${CASE_SELECT}
       WHERE ${conditions.join(" AND ")}
       ORDER BY jc.created_at DESC LIMIT 200`,
      values,
    );
    return { content: rows.map(mapCase), totalElements: rows.length };
  }

  async get(user: NgelpPrincipal, idOrRef: string) {
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query<JudicialCaseRow>(
      `${CASE_SELECT}
       WHERE (jc.id::text = $3 OR upper(jc.reference) = upper($3))
         AND ($1::boolean OR jc.issuer_institution_id = $2)
       LIMIT 1`,
      [global, institutionId, idOrRef],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "JUDICIAL_CASE_NOT_FOUND",
        detail: "Judicial case not found in your scope.",
      });
    }
    return mapCase(rows[0]);
  }

  async create(
    user: NgelpPrincipal,
    input: CreateJudicialCaseDto,
    correlationId?: string,
  ) {
    if (!REFER_ROLES.has(user.role) && !user.permissions?.includes("judicial:refer")) {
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
    const guarantee = await this.pool.query<{ issuer_institution_id: string }>(
      `SELECT issuer_institution_id FROM guarantee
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

    const seq = await this.pool.query<{ seq: string }>(
      "SELECT nextval('seq_judicial_case')::text AS seq",
    );
    const reference = `JC-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
    const { rows } = await this.pool.query<JudicialCaseRow>(
      `INSERT INTO judicial_case
         (reference, court_case_number, court_name, case_type, guarantee_id, claim_id,
          dispute_id, issuer_institution_id, external_reference, filing_date, notes,
          created_by_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        reference,
        input.courtCaseNumber?.trim() || null,
        input.courtName.trim(),
        (input.caseType ?? "CIVIL").toUpperCase(),
        input.guaranteeId,
        input.claimId ?? null,
        input.disputeId ?? null,
        guarantee.rows[0].issuer_institution_id,
        input.externalReference?.trim() || null,
        input.filingDate ?? null,
        input.notes?.trim() || null,
        user.sub,
      ],
    );
    if (input.disputeId) {
      const prior = await this.pool.query<{ status: string }>(
        "SELECT status FROM dispute WHERE id = $1 LIMIT 1",
        [input.disputeId],
      );
      const priorStatus = prior.rows[0]?.status ?? "OPEN";
      await this.pool.query(
        `UPDATE dispute
         SET judicial_case_id = $2, court_referred_at = now(), status = 'COURT_REFERRED',
             updated_at = now()
         WHERE id = $1`,
        [input.disputeId, rows[0].id],
      );
      await this.pool.query(
        `INSERT INTO dispute_status_history
           (dispute_id, from_status, to_status, actor_user_id, reason)
         VALUES ($1,$2,'COURT_REFERRED',$3,$4)`,
        [input.disputeId, priorStatus, user.sub, `Referred to ${input.courtName.trim()}`],
      );
    }
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: guarantee.rows[0].issuer_institution_id,
      action: "JUDICIAL_CASE_REFERRED",
      entityType: "judicial_case",
      entityId: rows[0].id,
      detail: `${reference} referred to ${input.courtName.trim()}`,
      resultingState: "REFERRED",
      correlationId,
    });
    await this.notifications.emitForInstitution(guarantee.rows[0].issuer_institution_id, {
      category: "workflow",
      title: "Court referral recorded",
      message: `${reference} was recorded for ${input.courtName.trim()}. External court integration is not configured.`,
      href: `/bank/legal-holds`,
      entityType: "judicial_case",
      entityId: rows[0].id,
    });
    return this.get(user, rows[0].id);
  }

  async update(
    user: NgelpPrincipal,
    idOrRef: string,
    input: UpdateJudicialCaseDto,
    correlationId?: string,
  ) {
    if (!MANAGE_ROLES.has(user.role) && !user.permissions?.includes("judicial:manage")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized officer may update a court reference.",
      });
    }
    const existing = await this.get(user, idOrRef);
    const { rows } = await this.pool.query<JudicialCaseRow>(
      `UPDATE judicial_case
       SET status = COALESCE($2, status),
           court_case_number = COALESCE($3, court_case_number),
           external_reference = COALESCE($4, external_reference),
           notes = COALESCE($5, notes),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        existing.id,
        input.status ?? null,
        input.courtCaseNumber?.trim() || null,
        input.externalReference?.trim() || null,
        input.notes?.trim() || null,
      ],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: existing.issuerInstitutionId,
      action: "JUDICIAL_CASE_UPDATED",
      entityType: "judicial_case",
      entityId: existing.id,
      detail: `Updated court reference ${existing.reference}`,
      previousState: existing.status,
      resultingState: rows[0]?.status ?? existing.status,
      correlationId,
    });
    return this.get(user, existing.id);
  }
}
