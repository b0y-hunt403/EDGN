import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import {
  AssignFraudAlertDto,
  FraudAlertQueryDto,
  RunFraudScreeningDto,
  TransitionFraudAlertDto,
  UpsertFraudRuleDto,
} from "./fraud.dto";
import {
  assertFraudAlertTransition,
  isFraudClosingStatus,
} from "./fraud-state";

const GLOBAL_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
]);

const FRAUD_READ_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
  "INSTITUTION_ADMIN",
  "BRANCH_MANAGER",
  "ISSUER_APPROVER",
  "ISSUER_CHECKER",
]);

const FRAUD_SCREEN_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "INSTITUTION_ADMIN",
  "BRANCH_MANAGER",
  "ISSUER_APPROVER",
  "ISSUER_CHECKER",
]);

const FRAUD_MANAGE_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "INSTITUTION_ADMIN",
  "ISSUER_APPROVER",
]);

const KNOWN_RULE_CODES = new Set([
  "DUP_APPLICATION",
  "DUP_CLAIM",
  "CLAIM_ABOVE_GUARANTEE",
  "CLAIM_ABOVE_REMAINING",
  "CLAIM_AFTER_EXPIRY",
  "DUP_PAYMENT",
  "SETTLEMENT_ABOVE_APPROVED",
  "SIGNATURE_ANOMALY",
  "DOCUMENT_DUPLICATE_HASH",
  "FAILED_AUTH_BURST",
  "PRIVILEGED_ACCESS_DENIED",
  "QR_ABUSE",
]);

const SEVERITY_SCORE: Record<string, number> = {
  LOW: 20,
  MEDIUM: 45,
  HIGH: 70,
  CRITICAL: 95,
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface FraudRuleRow {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
  severity: string;
  rule_type: string;
  definition: Record<string, unknown>;
  status: string;
  version_no: number;
  effective_from: string;
  effective_to: string | null;
  approved_by_user_id: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

interface AlertCandidate {
  ruleCode: string;
  severity: string;
  institutionId: string;
  guaranteeId?: string | null;
  applicationId?: string | null;
  claimId?: string | null;
  disputeId?: string | null;
  subject: string;
  detail: string;
  dedupeKey: string;
}

interface FraudAlertRow {
  id: string;
  reference: string;
  rule_id: string | null;
  rule_code: string;
  severity: string;
  status: string;
  institution_id: string | null;
  guarantee_id: string | null;
  application_id: string | null;
  claim_id: string | null;
  dispute_id: string | null;
  subject: string;
  detail: string;
  risk_score: number;
  dedupe_key: string;
  assigned_to_user_id: string | null;
  disposition: string | null;
  disposition_note: string | null;
  detected_at: string;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  institution_name?: string | null;
  guarantee_reference?: string | null;
  claim_reference?: string | null;
  assigned_to_name?: string | null;
}

function stableKey(parts: Array<string | number | null | undefined>): string {
  return createHash("sha256")
    .update(parts.map((p) => String(p ?? "")).join("|"))
    .digest("hex")
    .slice(0, 40);
}

function mapAlert(row: FraudAlertRow) {
  return {
    id: row.id,
    reference: row.reference,
    ruleId: row.rule_id,
    ruleCode: row.rule_code,
    severity: row.severity,
    status: row.status,
    institutionId: row.institution_id,
    institutionName: row.institution_name ?? null,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference ?? null,
    applicationId: row.application_id,
    claimId: row.claim_id,
    claimReference: row.claim_reference ?? null,
    disputeId: row.dispute_id,
    subject: row.subject,
    detail: row.detail,
    riskScore: row.risk_score,
    assignedToUserId: row.assigned_to_user_id,
    assignedToName: row.assigned_to_name ?? null,
    disposition: row.disposition,
    dispositionNote: row.disposition_note,
    detectedAt: row.detected_at,
    closedAt: row.closed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const ALERT_SELECT = `
  SELECT fa.*, i.legal_name AS institution_name,
         g.reference AS guarantee_reference,
         c.reference AS claim_reference,
         u.full_name AS assigned_to_name
  FROM fraud_alert fa
  LEFT JOIN institution i ON i.id = fa.institution_id
  LEFT JOIN guarantee g ON g.id = fa.guarantee_id
  LEFT JOIN claim c ON c.id = fa.claim_id
  LEFT JOIN platform_user u ON u.id = fa.assigned_to_user_id
`;

@Injectable()
export class FraudService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  private assertRole(user: NgelpPrincipal, allowed: Set<string>, detail: string): void {
    if (!allowed.has(user.role)) {
      throw new ForbiddenException({ code: "FORBIDDEN", detail });
    }
  }

  private scope(user: NgelpPrincipal): { global: boolean; institutionId: string | null } {
    const global = GLOBAL_ROLES.has(user.role);
    if (!global && !user.institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An institution context is required.",
      });
    }
    return { global, institutionId: user.institutionId };
  }

  private alertVisibility(): string {
    return "($1::boolean OR fa.institution_id = $2)";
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

  async listRules(user: NgelpPrincipal) {
    this.assertRole(user, FRAUD_READ_ROLES, "Fraud rule access is restricted.");
    const { rows } = await this.pool.query<FraudRuleRow>(
      `SELECT * FROM fraud_rule ORDER BY category, code`,
    );
    return {
      content: rows.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        category: r.category,
        description: r.description,
        severity: r.severity,
        ruleType: r.rule_type,
        definition: r.definition,
        status: r.status,
        versionNo: r.version_no,
        effectiveFrom: r.effective_from,
        effectiveTo: r.effective_to,
        approvedByUserId: r.approved_by_user_id,
        approvedAt: r.approved_at,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        executable: KNOWN_RULE_CODES.has(r.code),
      })),
      totalElements: rows.length,
    };
  }

  async upsertRule(
    user: NgelpPrincipal,
    input: UpsertFraudRuleDto,
    correlationId?: string,
  ) {
    if (user.role !== "PLATFORM_OPERATOR") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only a platform operator may configure fraud rules.",
      });
    }
    const code = input.code.trim().toUpperCase();
    if (!KNOWN_RULE_CODES.has(code)) {
      throw new BadRequestException({
        code: "UNKNOWN_FRAUD_RULE",
        detail: "The rule code has no deterministic detector implementation.",
      });
    }
    const effectiveFrom = input.effectiveFrom ?? new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) {
      throw new BadRequestException({
        code: "INVALID_EFFECTIVE_DATE",
        detail: "effectiveFrom must be an ISO date (YYYY-MM-DD).",
      });
    }
    if (
      input.effectiveTo &&
      !/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveTo)
    ) {
      throw new BadRequestException({
        code: "INVALID_EFFECTIVE_DATE",
        detail: "effectiveTo must be an ISO date (YYYY-MM-DD).",
      });
    }

    const result = await this.withTransaction(async (client) => {
      const existing = await client.query<FraudRuleRow>(
        "SELECT * FROM fraud_rule WHERE code = $1 FOR UPDATE",
        [code],
      );
      if (existing.rows[0]) {
        const current = existing.rows[0];
        const nextVersion = current.version_no + 1;
        const { rows } = await client.query<FraudRuleRow>(
          `UPDATE fraud_rule
           SET name = $2, category = $3, description = $4, severity = $5,
               status = $6, version_no = $7, effective_from = $8, effective_to = $9,
               approved_by_user_id = $10,
               approved_at = CASE WHEN $6 = 'ACTIVE' THEN now() ELSE approved_at END,
               updated_at = now()
           WHERE code = $1
           RETURNING *`,
          [
            code,
            input.name.trim(),
            input.category.trim().toUpperCase(),
            input.description?.trim() || null,
            input.severity,
            input.status ?? current.status,
            nextVersion,
            effectiveFrom,
            input.effectiveTo ?? null,
            user.sub,
          ],
        );
        await client.query(
          `INSERT INTO fraud_rule_version
             (rule_id, version_no, definition, severity, status, change_note,
              created_by_user_id, approved_by_user_id, approved_at, effective_from)
           VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,
                   CASE WHEN $5 = 'ACTIVE' THEN now() ELSE NULL END,$9)`,
          [
            current.id,
            nextVersion,
            JSON.stringify(current.definition ?? {}),
            input.severity,
            input.status ?? current.status,
            input.changeNote?.trim() || null,
            user.sub,
            user.sub,
            effectiveFrom,
          ],
        );
        return rows[0];
      }
      const { rows } = await client.query<FraudRuleRow>(
        `INSERT INTO fraud_rule
           (code, name, category, description, severity, definition, status, version_no,
            effective_from, effective_to, created_by_user_id, approved_by_user_id, approved_at)
         VALUES ($1,$2,$3,$4,$5,'{}'::jsonb,$6,1,$7,$8,$9,$9,
                 CASE WHEN $6 = 'ACTIVE' THEN now() ELSE NULL END)
         RETURNING *`,
        [
          code,
          input.name.trim(),
          input.category.trim().toUpperCase(),
          input.description?.trim() || null,
          input.severity,
          input.status ?? "DRAFT",
          effectiveFrom,
          input.effectiveTo ?? null,
          user.sub,
        ],
      );
      await client.query(
        `INSERT INTO fraud_rule_version
           (rule_id, version_no, definition, severity, status, change_note,
            created_by_user_id, approved_by_user_id, approved_at, effective_from)
         VALUES ($1,1,'{}'::jsonb,$2,$3,$4,$5,$5,
                 CASE WHEN $3 = 'ACTIVE' THEN now() ELSE NULL END,$6)`,
        [
          rows[0].id,
          input.severity,
          input.status ?? "DRAFT",
          input.changeNote?.trim() || null,
          user.sub,
          effectiveFrom,
        ],
      );
      return rows[0];
    });

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "FRAUD_RULE_UPSERTED",
      entityType: "fraud_rule",
      entityId: result.id,
      detail: `${code} v${result.version_no} (${result.status}, ${result.severity})`,
      correlationId,
    });
    return result;
  }

  async screen(
    user: NgelpPrincipal,
    input: RunFraudScreeningDto,
    correlationId?: string,
  ) {
    this.assertRole(user, FRAUD_SCREEN_ROLES, "You cannot run a fraud screening.");
    const { global, institutionId } = this.scope(user);

    let guaranteeId: string | null = null;
    let claimId: string | null = null;
    if (input.guaranteeId) {
      if (!UUID_REGEX.test(input.guaranteeId)) {
        throw new BadRequestException({
          code: "INVALID_GUARANTEE_ID",
          detail: "A valid guarantee id is required.",
        });
      }
      const guarantee = await this.pool.query<{ issuer_institution_id: string }>(
        `SELECT issuer_institution_id FROM guarantee
         WHERE id = $1 AND ($2::boolean OR issuer_institution_id = $3) LIMIT 1`,
        [input.guaranteeId, global, institutionId],
      );
      if (!guarantee.rows[0]) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "The guarantee is outside your institution scope.",
        });
      }
      guaranteeId = input.guaranteeId;
      if (!global && guarantee.rows[0].issuer_institution_id !== institutionId) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "The guarantee is outside your institution scope.",
        });
      }
    }
    if (input.claimId) {
      if (!UUID_REGEX.test(input.claimId)) {
        throw new BadRequestException({
          code: "INVALID_CLAIM_ID",
          detail: "A valid claim id is required.",
        });
      }
      const claim = await this.pool.query<{
        guarantee_id: string | null;
        issuer_institution_id: string | null;
      }>(
        `SELECT c.guarantee_id, g.issuer_institution_id
         FROM claim c LEFT JOIN guarantee g ON g.id = c.guarantee_id
         WHERE c.id = $1 LIMIT 1`,
        [input.claimId],
      );
      if (!claim.rows[0]) {
        throw new NotFoundException({ code: "CLAIM_NOT_FOUND", detail: "Claim not found." });
      }
      if (
        !global &&
        claim.rows[0].issuer_institution_id !== institutionId
      ) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "The claim is outside your institution scope.",
        });
      }
      if (guaranteeId && claim.rows[0].guarantee_id !== guaranteeId) {
        throw new BadRequestException({
          code: "CLAIM_LINK_MISMATCH",
          detail: "The claim does not belong to the selected guarantee.",
        });
      }
      claimId = input.claimId;
      guaranteeId = guaranteeId ?? claim.rows[0].guarantee_id;
    }

    const targetInstitutionId =
      institutionId ??
      (guaranteeId
        ? (
            await this.pool.query<{ issuer_institution_id: string }>(
              "SELECT issuer_institution_id FROM guarantee WHERE id = $1",
              [guaranteeId],
            )
          ).rows[0]?.issuer_institution_id ?? null
        : null);
    if (!targetInstitutionId) {
      throw new BadRequestException({
        code: "INSTITUTION_REQUIRED",
        detail: "Select an institution or a guarantee to screen.",
      });
    }

    const rules = await this.pool.query<FraudRuleRow>(
      `SELECT * FROM fraud_rule
       WHERE status = 'ACTIVE'
         AND effective_from <= CURRENT_DATE
         AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
       ORDER BY code`,
    );
    const activeRules = new Map(rules.rows.map((r) => [r.code, r]));

    const candidates: AlertCandidate[] = [];
    const add = (ruleCode: string, candidate: Omit<AlertCandidate, "ruleCode" | "severity">) => {
      const rule = activeRules.get(ruleCode);
      if (!rule) return;
      candidates.push({
        ...candidate,
        ruleCode,
        severity: rule.severity,
      });
    };

    await this.detectDuplicateGuarantees(targetInstitutionId, guaranteeId, add);
    await this.detectClaims(targetInstitutionId, guaranteeId, claimId, add);
    await this.detectPayments(targetInstitutionId, guaranteeId, claimId, add);
    await this.detectSignatureAnomalies(targetInstitutionId, guaranteeId, add);
    await this.detectDocumentHashes(targetInstitutionId, guaranteeId, add);

    if (input.institutionWide || (!guaranteeId && !claimId)) {
      await this.detectAccessAnomalies(targetInstitutionId, add);
    }

    const inserted = await this.persistCandidates(
      user,
      candidates,
      targetInstitutionId,
      correlationId,
    );
    return {
      screenedAt: new Date().toISOString(),
      institutionId: targetInstitutionId,
      guaranteeId,
      claimId,
      rulesEvaluated: activeRules.size,
      alertsRaised: inserted.length,
      alerts: inserted,
    };
  }

  private async detectDuplicateGuarantees(
    institutionId: string,
    guaranteeId: string | null,
    add: (
      ruleCode: string,
      candidate: Omit<AlertCandidate, "ruleCode" | "severity">,
    ) => void,
  ): Promise<void> {
    const { rows } = await this.pool.query<{
      issuer_institution_id: string;
      applicant_institution_id: string | null;
      contract_reference: string;
      guarantee_type: string;
      amount: string;
      ids: string[];
      references: string[];
      count: string;
    }>(
      `SELECT g.issuer_institution_id,
              g.applicant_institution_id,
              g.contract_reference,
              g.guarantee_type,
              g.amount::text,
              array_agg(g.id::text ORDER BY g.created_at DESC) AS ids,
              array_agg(g.reference ORDER BY g.created_at DESC) AS references,
              count(*)::text AS count
       FROM guarantee g
       WHERE g.issuer_institution_id = $1
         AND g.contract_reference IS NOT NULL
         AND g.created_at >= now() - interval '180 days'
         AND ($2::uuid IS NULL OR g.id = $2)
       GROUP BY g.issuer_institution_id, g.applicant_institution_id,
                g.contract_reference, g.guarantee_type, g.amount
       HAVING count(*) > 1`,
      [institutionId, guaranteeId],
    );
    for (const row of rows) {
      add("DUP_APPLICATION", {
        institutionId,
        guaranteeId: row.ids[0],
        subject: `Duplicate guarantee applications for ${row.contract_reference}`,
        detail: `${row.count} guarantees share applicant, contract reference, type and amount (${row.references.join(", ")}).`,
        dedupeKey: `DUP_APPLICATION:${stableKey([
          row.applicant_institution_id,
          row.contract_reference,
          row.guarantee_type,
          row.amount,
        ])}`,
      });
    }
  }

  private async detectClaims(
    institutionId: string,
    guaranteeId: string | null,
    claimId: string | null,
    add: (
      ruleCode: string,
      candidate: Omit<AlertCandidate, "ruleCode" | "severity">,
    ) => void,
  ): Promise<void> {
    const duplicates = await this.pool.query<{
      guarantee_id: string;
      claimant_institution_id: string | null;
      amount: string;
      ids: string[];
      references: string[];
      count: string;
    }>(
      `SELECT c.guarantee_id, c.claimant_institution_id, c.amount::text,
              array_agg(c.id::text ORDER BY c.submitted_at DESC) AS ids,
              array_agg(c.reference ORDER BY c.submitted_at DESC) AS references,
              count(*)::text AS count
       FROM claim c
       JOIN guarantee g ON g.id = c.guarantee_id
       WHERE g.issuer_institution_id = $1
         AND c.submitted_at >= now() - interval '365 days'
         AND ($2::uuid IS NULL OR c.guarantee_id = $2)
         AND ($3::uuid IS NULL OR c.id = $3)
       GROUP BY c.guarantee_id, c.claimant_institution_id, c.amount
       HAVING count(*) > 1`,
      [institutionId, guaranteeId, claimId],
    );
    for (const row of duplicates.rows) {
      add("DUP_CLAIM", {
        institutionId,
        guaranteeId: row.guarantee_id,
        claimId: row.ids[0],
        subject: "Duplicate claim presentation",
        detail: `${row.count} claims present the same claimant and amount (${row.references.join(", ")}).`,
        dedupeKey: `DUP_CLAIM:${stableKey([
          row.guarantee_id,
          row.claimant_institution_id,
          row.amount,
        ])}`,
      });
    }

    const exposure = await this.pool.query<{
      claim_id: string;
      guarantee_id: string;
      claim_reference: string;
      claim_amount: string;
      guarantee_amount: string;
      submitted_at: string;
      expiry_date: string;
      approved_amount: string | null;
    }>(
      `SELECT c.id AS claim_id, c.guarantee_id, c.reference AS claim_reference,
              c.amount::text AS claim_amount, g.amount::text AS guarantee_amount,
              c.submitted_at::text, g.expiry_date::text,
              c.approved_amount::text
       FROM claim c
       JOIN guarantee g ON g.id = c.guarantee_id
       WHERE g.issuer_institution_id = $1
         AND ($2::uuid IS NULL OR c.guarantee_id = $2)
         AND ($3::uuid IS NULL OR c.id = $3)`,
      [institutionId, guaranteeId, claimId],
    );
    const byGuarantee = new Map<string, { total: number; amount: number }>();
    for (const row of exposure.rows) {
      const guaranteeAmount = Number(row.guarantee_amount);
      const claimAmount = Number(row.claim_amount);
      if (claimAmount > guaranteeAmount) {
        add("CLAIM_ABOVE_GUARANTEE", {
          institutionId,
          guaranteeId: row.guarantee_id,
          claimId: row.claim_id,
          subject: "Claim exceeds guarantee face value",
          detail: `Claim ${row.claim_reference} (${claimAmount}) exceeds guarantee value ${guaranteeAmount}.`,
          dedupeKey: `CLAIM_ABOVE_GUARANTEE:${row.claim_id}:${row.claim_amount}`,
        });
      }
      if (row.submitted_at.slice(0, 10) > row.expiry_date) {
        add("CLAIM_AFTER_EXPIRY", {
          institutionId,
          guaranteeId: row.guarantee_id,
          claimId: row.claim_id,
          subject: "Claim presented after expiry",
          detail: `Claim ${row.claim_reference} was submitted ${row.submitted_at.slice(0, 10)} after expiry ${row.expiry_date}.`,
          dedupeKey: `CLAIM_AFTER_EXPIRY:${row.claim_id}`,
        });
      }
      const current = byGuarantee.get(row.guarantee_id) ?? { total: 0, amount: guaranteeAmount };
      current.total += claimAmount;
      byGuarantee.set(row.guarantee_id, current);
    }
    for (const [gid, value] of byGuarantee.entries()) {
      if (value.total > value.amount) {
        add("CLAIM_ABOVE_REMAINING", {
          institutionId,
          guaranteeId: gid,
          subject: "Cumulative claims exceed guarantee liability",
          detail: `Presented claims total ${value.total} against guarantee value ${value.amount}.`,
          dedupeKey: `CLAIM_ABOVE_REMAINING:${gid}:${value.total}`,
        });
      }
    }
  }

  private async detectPayments(
    institutionId: string,
    guaranteeId: string | null,
    claimId: string | null,
    add: (
      ruleCode: string,
      candidate: Omit<AlertCandidate, "ruleCode" | "severity">,
    ) => void,
  ): Promise<void> {
    const duplicates = await this.pool.query<{
      claim_id: string;
      guarantee_id: string;
      payment_reference: string;
      references: string[];
      count: string;
    }>(
      `SELECT ps.claim_id, ps.guarantee_id, ps.payment_reference,
              array_agg(ps.reference ORDER BY ps.created_at DESC) AS references,
              count(*)::text AS count
       FROM payment_settlement ps
       JOIN guarantee g ON g.id = ps.guarantee_id
       WHERE g.issuer_institution_id = $1
         AND ($2::uuid IS NULL OR ps.guarantee_id = $2)
         AND ($3::uuid IS NULL OR ps.claim_id = $3)
       GROUP BY ps.claim_id, ps.guarantee_id, ps.payment_reference
       HAVING count(*) > 1`,
      [institutionId, guaranteeId, claimId],
    );
    for (const row of duplicates.rows) {
      add("DUP_PAYMENT", {
        institutionId,
        guaranteeId: row.guarantee_id,
        claimId: row.claim_id,
        subject: "Duplicate claim payment reference",
        detail: `Payment reference ${row.payment_reference} appears ${row.count} times (${row.references.join(", ")}).`,
        dedupeKey: `DUP_PAYMENT:${stableKey([
          row.claim_id,
          row.payment_reference,
        ])}`,
      });
    }

    const overpayments = await this.pool.query<{
      settlement_id: string;
      claim_id: string;
      guarantee_id: string;
      settlement_reference: string;
      amount: string;
      approved_amount: string | null;
    }>(
      `SELECT ps.id AS settlement_id, ps.claim_id, ps.guarantee_id,
              ps.reference AS settlement_reference, ps.amount::text,
              c.approved_amount::text
       FROM payment_settlement ps
       JOIN claim c ON c.id = ps.claim_id
       JOIN guarantee g ON g.id = ps.guarantee_id
       WHERE g.issuer_institution_id = $1
         AND c.approved_amount IS NOT NULL
         AND ps.amount > c.approved_amount
         AND ($2::uuid IS NULL OR ps.guarantee_id = $2)
         AND ($3::uuid IS NULL OR ps.claim_id = $3)`,
      [institutionId, guaranteeId, claimId],
    );
    for (const row of overpayments.rows) {
      add("SETTLEMENT_ABOVE_APPROVED", {
        institutionId,
        guaranteeId: row.guarantee_id,
        claimId: row.claim_id,
        subject: "Settlement exceeds approved claim",
        detail: `Settlement ${row.settlement_reference} (${row.amount}) exceeds approved claim amount ${row.approved_amount}.`,
        dedupeKey: `SETTLEMENT_ABOVE_APPROVED:${row.settlement_id}`,
      });
    }
  }

  private async detectSignatureAnomalies(
    institutionId: string,
    guaranteeId: string | null,
    add: (
      ruleCode: string,
      candidate: Omit<AlertCandidate, "ruleCode" | "severity">,
    ) => void,
  ): Promise<void> {
    const { rows } = await this.pool.query<{
      id: string;
      reference: string;
      signature_status: string;
      signature_validation_result: string | null;
    }>(
      `SELECT id, reference, signature_status, signature_validation_result
       FROM guarantee
       WHERE issuer_institution_id = $1
         AND (signature_status <> 'SIGNED'
              OR coalesce(signature_validation_result, '') NOT IN
                 ('VALID_AUTHORIZED_ISSUER_SEAL','VALID_AUTHORIZED_ISSUER_SIGNATURE'))
         AND ($2::uuid IS NULL OR id = $2)`,
      [institutionId, guaranteeId],
    );
    for (const row of rows) {
      add("SIGNATURE_ANOMALY", {
        institutionId,
        guaranteeId: row.id,
        subject: "Guarantee signature anomaly",
        detail: `Guarantee ${row.reference} has signature status ${row.signature_status} and validation ${row.signature_validation_result ?? "none"}.`,
        dedupeKey: `SIGNATURE_ANOMALY:${row.id}:${row.signature_status}:${row.signature_validation_result ?? ""}`,
      });
    }
  }

  private async detectDocumentHashes(
    institutionId: string,
    guaranteeId: string | null,
    add: (
      ruleCode: string,
      candidate: Omit<AlertCandidate, "ruleCode" | "severity">,
    ) => void,
  ): Promise<void> {
    const { rows } = await this.pool.query<{
      sha256_hash: string;
      count: string;
      entity_types: string[];
      entity_ids: string[];
    }>(
      `SELECT d.sha256_hash, count(*)::text AS count,
              array_agg(DISTINCT d.entity_type) AS entity_types,
              array_agg(DISTINCT d.entity_id::text) AS entity_ids
       FROM document d
       WHERE d.owner_institution_id = $1
         AND ($2::uuid IS NULL OR d.entity_id = $2)
       GROUP BY d.sha256_hash
       HAVING count(DISTINCT d.entity_id) > 1`,
      [institutionId, guaranteeId],
    );
    for (const row of rows) {
      add("DOCUMENT_DUPLICATE_HASH", {
        institutionId,
        guaranteeId: guaranteeId ?? null,
        subject: "Reused document digest",
        detail: `Digest ${row.sha256_hash.slice(0, 12)}… is attached to ${row.count} records (${row.entity_types.join(", ")}).`,
        dedupeKey: `DOCUMENT_DUPLICATE_HASH:${stableKey([
          row.sha256_hash,
          row.entity_ids.sort().join(","),
        ])}`,
      });
    }
  }

  private async detectAccessAnomalies(
    institutionId: string,
    add: (
      ruleCode: string,
      candidate: Omit<AlertCandidate, "ruleCode" | "severity">,
    ) => void,
  ): Promise<void> {
    const failedAuth = await this.pool.query<{
      actor_email: string;
      count: string;
      first_at: string;
      last_at: string;
    }>(
      `SELECT coalesce(actor_email, 'unknown') AS actor_email, count(*)::text AS count,
              min(created_at)::text AS first_at, max(created_at)::text AS last_at
       FROM audit_event
       WHERE action LIKE 'LOGIN_FAILED%'
         AND created_at >= now() - interval '15 minutes'
         AND (institution_id = $1 OR institution_id IS NULL)
       GROUP BY actor_email
       HAVING count(*) >= 5`,
      [institutionId],
    );
    for (const row of failedAuth.rows) {
      add("FAILED_AUTH_BURST", {
        institutionId,
        subject: "Repeated failed authentication",
        detail: `${row.count} failed logins for ${row.actor_email} between ${row.first_at} and ${row.last_at}.`,
        dedupeKey: `FAILED_AUTH_BURST:${stableKey([
          institutionId,
          row.actor_email,
          row.last_at.slice(0, 16),
        ])}`,
      });
    }

    const denied = await this.pool.query<{
      actor_email: string;
      count: string;
      last_at: string;
    }>(
      `SELECT coalesce(actor_email, 'unknown') AS actor_email, count(*)::text AS count,
              max(created_at)::text AS last_at
       FROM audit_event
       WHERE authorization_outcome = 'DENIED'
         AND created_at >= now() - interval '60 minutes'
         AND (institution_id = $1 OR institution_id IS NULL)
       GROUP BY actor_email
       HAVING count(*) >= 3`,
      [institutionId],
    );
    for (const row of denied.rows) {
      add("PRIVILEGED_ACCESS_DENIED", {
        institutionId,
        subject: "Repeated privileged access denial",
        detail: `${row.count} denied actions for ${row.actor_email} in the last hour.`,
        dedupeKey: `PRIVILEGED_ACCESS_DENIED:${stableKey([
          institutionId,
          row.actor_email,
          row.last_at.slice(0, 13),
        ])}`,
      });
    }

    const qr = await this.pool.query<{
      verifier_ip: string;
      count: string;
      last_at: string;
    }>(
      `SELECT verifier_ip, count(*)::text AS count, max(verified_at)::text AS last_at
       FROM beneficiary_verification_log
       WHERE outcome <> 'VERIFIED'
         AND verified_at >= now() - interval '60 minutes'
         AND verifier_ip IS NOT NULL
       GROUP BY verifier_ip
       HAVING count(*) >= 20`,
      [],
    );
    for (const row of qr.rows) {
      add("QR_ABUSE", {
        institutionId,
        subject: "Abnormal public verification activity",
        detail: `${row.count} unsuccessful verification attempts from ${row.verifier_ip}.`,
        dedupeKey: `QR_ABUSE:${stableKey([
          row.verifier_ip,
          row.last_at.slice(0, 13),
        ])}`,
      });
    }
  }

  private async persistCandidates(
    user: NgelpPrincipal,
    candidates: AlertCandidate[],
    institutionId: string,
    correlationId?: string,
  ) {
    if (candidates.length === 0) return [];
    const rules = await this.pool.query<{ id: string; code: string }>(
      `SELECT id, code FROM fraud_rule WHERE code = ANY($1::text[])`,
      [candidates.map((c) => c.ruleCode)],
    );
    const ruleIds = new Map(rules.rows.map((r) => [r.code, r.id]));
    const created: ReturnType<typeof mapAlert>[] = [];

    for (const candidate of candidates) {
      const inserted = await this.withTransaction(async (client) => {
        const seq = await client.query<{ seq: string }>(
          "SELECT nextval('seq_fraud_alert')::text AS seq",
        );
        const reference = `FR-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
        const { rows } = await client.query<FraudAlertRow>(
          `INSERT INTO fraud_alert
             (reference, rule_id, rule_code, severity, status, institution_id,
              guarantee_id, application_id, claim_id, dispute_id, subject, detail,
              risk_score, dedupe_key, detected_at)
           VALUES ($1,$2,$3,$4,'OPEN',$5,$6,$7,$8,$9,$10,$11,$12,$13,now())
           ON CONFLICT (dedupe_key) DO NOTHING
           RETURNING *`,
          [
            reference,
            ruleIds.get(candidate.ruleCode) ?? null,
            candidate.ruleCode,
            candidate.severity,
            candidate.institutionId ?? institutionId,
            candidate.guaranteeId ?? null,
            candidate.applicationId ?? null,
            candidate.claimId ?? null,
            candidate.disputeId ?? null,
            candidate.subject.slice(0, 250),
            candidate.detail.slice(0, 2000),
            SEVERITY_SCORE[candidate.severity] ?? 0,
            candidate.dedupeKey,
          ],
        );
        if (!rows[0]) return null;
        await client.query(
          `INSERT INTO fraud_alert_event
             (alert_id, event_type, from_status, to_status, actor_user_id, actor_name,
              actor_role, detail)
           VALUES ($1,'ALERT_RAISED',NULL,'OPEN',$2,$3,$4,$5)`,
          [
            rows[0].id,
            user.sub,
            user.email || user.sub,
            user.role,
            candidate.detail.slice(0, 2000),
          ],
        );
        await this.audit.record(
          {
            actorEmail: user.email,
            actorUserId: user.sub,
            institutionId: candidate.institutionId ?? institutionId,
            action: "FRAUD_ALERT_RAISED",
            entityType: "fraud_alert",
            entityId: rows[0].id,
            detail: `${candidate.ruleCode}: ${candidate.subject}`,
            resultingState: "OPEN",
            correlationId,
          },
          client,
        );
        return rows[0];
      });
      if (inserted) {
        created.push(
          mapAlert({
            ...inserted,
            institution_name: undefined,
            guarantee_reference: undefined,
            claim_reference: undefined,
            assigned_to_name: undefined,
          }),
        );
      }
    }

    if (created.length > 0) {
      await this.notifications.emitForInstitution(institutionId, {
        category: "security",
        title: `${created.length} new fraud alert${created.length === 1 ? "" : "s"}`,
        message: created
          .slice(0, 3)
          .map((a) => `${a.ruleCode}: ${a.subject}`)
          .join("; "),
        href: "/admin/fraud",
        entityType: "fraud_alert",
        entityId: created[0].id,
      });
    }
    return created;
  }

  async listAlerts(user: NgelpPrincipal, query: FraudAlertQueryDto = {}) {
    this.assertRole(user, FRAUD_READ_ROLES, "Fraud alert access is restricted.");
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    const conditions = [this.alertVisibility()];
    if (query.status) {
      values.push(query.status.toUpperCase());
      conditions.push(`fa.status = $${values.length}`);
    }
    if (query.severity) {
      values.push(query.severity.toUpperCase());
      conditions.push(`fa.severity = $${values.length}`);
    }
    if (query.ruleCode) {
      values.push(query.ruleCode.toUpperCase());
      conditions.push(`fa.rule_code = $${values.length}`);
    }
    if (query.assignedToMe === "true") {
      values.push(user.sub);
      conditions.push(`fa.assigned_to_user_id = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(fa.reference) LIKE $${values.length}
          OR lower(fa.subject) LIKE $${values.length}
          OR lower(fa.rule_code) LIKE $${values.length}
          OR lower(coalesce(g.reference,'')) LIKE $${values.length})`,
      );
    }
    const page = Math.max(0, Number(query.page ?? 0) || 0);
    const size = Math.min(200, Math.max(1, Number(query.size ?? 50) || 50));
    values.push(size, page * size);
    const { rows } = await this.pool.query<FraudAlertRow>(
      `${ALERT_SELECT}
       WHERE ${conditions.join(" AND ")}
       ORDER BY
         CASE fa.severity
           WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3
         END,
         fa.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return {
      content: rows.map(mapAlert),
      totalElements: rows.length,
      page,
      size,
    };
  }

  async getAlert(user: NgelpPrincipal, id: string) {
    this.assertRole(user, FRAUD_READ_ROLES, "Fraud alert access is restricted.");
    const alert = await this.loadAlert(user, id);
    const events = await this.pool.query(
      `SELECT id, event_type, from_status, to_status, actor_user_id, actor_name,
              actor_role, detail, metadata, created_at
       FROM fraud_alert_event WHERE alert_id = $1 ORDER BY created_at ASC`,
      [alert.id],
    );
    return { ...mapAlert(alert), events: events.rows };
  }

  async assignAlert(
    user: NgelpPrincipal,
    id: string,
    input: AssignFraudAlertDto,
    correlationId?: string,
  ) {
    this.assertRole(user, FRAUD_MANAGE_ROLES, "You cannot assign this fraud alert.");
    const alert = await this.loadAlert(user, id);
    let assignedTo: string | null = null;
    if (input.assignedToUserId) {
      if (!UUID_REGEX.test(input.assignedToUserId)) {
        throw new BadRequestException({
          code: "INVALID_USER_ID",
          detail: "A valid user id is required.",
        });
      }
      const target = await this.pool.query<{ role_code: string; institution_id: string | null }>(
        "SELECT role_code, institution_id FROM platform_user WHERE id = $1 AND status = 'ACTIVE' LIMIT 1",
        [input.assignedToUserId],
      );
      if (!target.rows[0]) {
        throw new BadRequestException({
          code: "USER_NOT_ACTIVE",
          detail: "The selected user is not active.",
        });
      }
      if (
        user.role !== "PLATFORM_OPERATOR" &&
        target.rows[0].institution_id !== (alert.institution_id ?? user.institutionId)
      ) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "The selected user belongs to another institution.",
        });
      }
      assignedTo = input.assignedToUserId;
    }
    const { rows } = await this.pool.query<FraudAlertRow>(
      `UPDATE fraud_alert
       SET assigned_to_user_id = $2, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [alert.id, assignedTo],
    );
    await this.pool.query(
      `INSERT INTO fraud_alert_event
         (alert_id, event_type, actor_user_id, actor_name, actor_role, detail)
       VALUES ($1,'ALERT_ASSIGNED',$2,$3,$4,$5)`,
      [
        alert.id,
        user.sub,
        user.email || user.sub,
        user.role,
        assignedTo ? `Assigned to ${assignedTo}` : "Assignment cleared",
      ],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: alert.institution_id,
      action: "FRAUD_ALERT_ASSIGNED",
      entityType: "fraud_alert",
      entityId: alert.id,
      detail: assignedTo ? `Assigned to ${assignedTo}` : "Assignment cleared",
      correlationId,
    });
    return mapAlert(rows[0]);
  }

  async transitionAlert(
    user: NgelpPrincipal,
    id: string,
    input: TransitionFraudAlertDto,
    correlationId?: string,
  ) {
    this.assertRole(user, FRAUD_MANAGE_ROLES, "You cannot disposition this fraud alert.");
    const alert = await this.loadAlert(user, id);
    assertFraudAlertTransition(alert.status, input.status);
    const isClosure = isFraudClosingStatus(input.status);
    const { rows } = await this.pool.query<FraudAlertRow>(
      `UPDATE fraud_alert
       SET status = $2,
           disposition = COALESCE($3, disposition),
           disposition_note = $4,
           closed_at = CASE WHEN $5::boolean THEN now() ELSE closed_at END,
           updated_at = now()
       WHERE id = $1 RETURNING *`,
      [
        alert.id,
        input.status,
        input.disposition?.trim() || (isClosure ? input.status : null),
        input.note?.trim() || input.reason.trim(),
        isClosure,
      ],
    );
    await this.pool.query(
      `INSERT INTO fraud_alert_event
         (alert_id, event_type, from_status, to_status, actor_user_id, actor_name,
          actor_role, detail)
       VALUES ($1,'STATUS_CHANGED',$2,$3,$4,$5,$6,$7)`,
      [
        alert.id,
        alert.status,
        input.status,
        user.sub,
        user.email || user.sub,
        user.role,
        input.reason.trim(),
      ],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: alert.institution_id,
      action: "FRAUD_ALERT_DISPOSITIONED",
      entityType: "fraud_alert",
      entityId: alert.id,
      detail: `${alert.status} -> ${input.status}: ${input.reason.trim()}`,
      previousState: alert.status,
      resultingState: input.status,
      correlationId,
    });
    if (input.status === "CONFIRMED") {
      await this.notifications.emitForInstitution(alert.institution_id, {
        category: "security",
        title: "Confirmed fraud alert",
        message: `${alert.reference} (${alert.rule_code}) was confirmed: ${input.reason.trim()}`,
        href: "/admin/fraud",
        entityType: "fraud_alert",
        entityId: alert.id,
      });
    }
    return mapAlert(rows[0]);
  }

  async dashboard(user: NgelpPrincipal) {
    this.assertRole(user, FRAUD_READ_ROLES, "Fraud dashboard access is restricted.");
    const { global, institutionId } = this.scope(user);
    const scope = this.alertVisibility();
    const [byStatus, bySeverity, byRule, trend, recent] = await Promise.all([
      this.pool.query(
        `SELECT status, count(*)::int AS count FROM fraud_alert fa
         WHERE ${scope} GROUP BY status`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT severity, count(*)::int AS count FROM fraud_alert fa
         WHERE ${scope} AND status NOT IN ('FALSE_POSITIVE','CLOSED')
         GROUP BY severity`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT rule_code, count(*)::int AS count FROM fraud_alert fa
         WHERE ${scope} GROUP BY rule_code ORDER BY count DESC LIMIT 20`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
                count(*)::int AS count
         FROM fraud_alert fa
         WHERE ${scope} AND created_at >= now() - interval '30 days'
         GROUP BY day ORDER BY day`,
        [global, institutionId],
      ),
      this.pool.query<FraudAlertRow>(
        `${ALERT_SELECT}
         WHERE ${scope} AND fa.status NOT IN ('FALSE_POSITIVE','CLOSED')
         ORDER BY CASE fa.severity
                    WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1
                    WHEN 'MEDIUM' THEN 2 ELSE 3 END,
                  fa.created_at DESC
         LIMIT 10`,
        [global, institutionId],
      ),
    ]);
    return {
      byStatus: Object.fromEntries(byStatus.rows.map((r) => [r.status, r.count])),
      openBySeverity: Object.fromEntries(
        bySeverity.rows.map((r) => [r.severity, r.count]),
      ),
      byRule: byRule.rows,
      trend: trend.rows,
      recentAlerts: recent.rows.map(mapAlert),
      asOf: new Date().toISOString(),
    };
  }

  private async loadAlert(user: NgelpPrincipal, id: string): Promise<FraudAlertRow> {
    if (!UUID_REGEX.test(id) && !id.startsWith("FR-")) {
      throw new BadRequestException({
        code: "INVALID_ALERT_ID",
        detail: "A valid alert id or reference is required.",
      });
    }
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query<FraudAlertRow>(
      `${ALERT_SELECT}
       WHERE (fa.id::text = $3 OR upper(fa.reference) = upper($3))
         AND ${this.alertVisibility()}
       LIMIT 1`,
      [global, institutionId, id],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "FRAUD_ALERT_NOT_FOUND",
        detail: "Fraud alert not found in your scope.",
      });
    }
    return rows[0];
  }
}
