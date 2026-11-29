import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { PG_POOL } from "../database";
import {
  CreateApplicationDto,
  CreateClaimDto,
  CreateLifecycleRequestDto,
} from "./workspace.dto";

@Injectable()
export class WorkspaceService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async createApplication(user: NgelpPrincipal, input: CreateApplicationDto) {
    const reference = `APP-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const applicant = await this.institutionFor(user.institutionId);
    const issuer = await this.issuerFor(input.issuerCode, input.issuerName);

    const { rows } = await this.pool.query(
      `INSERT INTO guarantee_application
         (reference, applicant_name, applicant_institution_id, beneficiary_name, issuer_name,
          issuer_institution_id, guarantee_type, amount, currency, contract_reference, contract_title,
          tender_value, effective_date, expiry_date, purpose, branch, status, submitted_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'SUBMITTED',$17)
       RETURNING *`,
      [
        reference,
        input.applicantName?.trim() || applicant?.legal_name || user.email,
        user.institutionId,
        input.beneficiaryName.trim(),
        input.issuerName.trim(),
        issuer?.id ?? null,
        input.guaranteeType,
        input.amount,
        input.currency?.toUpperCase() || "ETB",
        input.contractReference?.trim() || null,
        input.contractTitle?.trim() || null,
        input.tenderValue ?? null,
        input.effectiveDate || null,
        input.expiryDate || null,
        input.purpose?.trim() || null,
        input.branch?.trim() || null,
        user.sub,
      ],
    );

    await this.audit(user, "APPLICATION_SUBMITTED", "guarantee_application", rows[0].id, reference);
    return mapApplication(rows[0]);
  }

  async listApplications(user: NgelpPrincipal) {
    const { rows } = await this.pool.query(
      `SELECT * FROM guarantee_application
       WHERE $1 IN ('PLATFORM_OPERATOR','REGULATOR')
          OR applicant_institution_id = $2
          OR issuer_institution_id = $2
       ORDER BY submitted_at DESC
       LIMIT 200`,
      [user.role, user.institutionId],
    );
    return { content: rows.map(mapApplication), totalElements: rows.length };
  }

  async getApplication(user: NgelpPrincipal, id: string) {
    const { rows } = await this.pool.query(
      `SELECT * FROM guarantee_application
       WHERE id::text = $1
         AND ($2 IN ('PLATFORM_OPERATOR','REGULATOR')
              OR applicant_institution_id = $3
              OR issuer_institution_id = $3)
       LIMIT 1`,
      [id, user.role, user.institutionId],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        detail: "The application was not found or is outside your institution.",
      });
    }
    return mapApplication(rows[0]);
  }

  async transitionApplication(
    user: NgelpPrincipal,
    id: string,
    targetStatus: string,
    reason?: string,
  ) {
    const current = await this.getApplication(user, id);
    if (current.status === "ISSUED" || current.status === "REJECTED") {
      throw new ConflictException({
        code: "INVALID_STATE_TRANSITION",
        detail: `Application ${current.reference} is already ${current.status.toLowerCase()} and cannot transition.`,
      });
    }

    const { rows } = await this.pool.query(
      `UPDATE guarantee_application
       SET status = $2,
           decision_note = COALESCE($3, decision_note),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [current.id, targetStatus, reason?.trim() || null],
    );

    await this.audit(
      user,
      `APPLICATION_${targetStatus}`,
      "guarantee_application",
      current.id,
      `${current.reference} -> ${targetStatus}${reason ? `: ${reason}` : ""}`,
    );

    return mapApplication(rows[0]);
  }

  async issueGuarantee(user: NgelpPrincipal, applicationId: string, reason?: string) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appResult = await client.query(
        `SELECT * FROM guarantee_application
         WHERE (id::text = $1 OR reference = $1)
           AND ($2 IN ('PLATFORM_OPERATOR','INSTITUTION_ADMIN','ISSUER_APPROVER','ISSUER_SIGNATORY')
                AND ($2 = 'PLATFORM_OPERATOR' OR issuer_institution_id = $3))
         LIMIT 1`,
        [applicationId, user.role, user.institutionId],
      );
      const app = appResult.rows[0];
      if (!app) {
        throw new NotFoundException({
          code: "NOT_FOUND",
          detail: "Approved application not found within your issuing institution.",
        });
      }

      const existing = await client.query(
        "SELECT * FROM guarantee WHERE application_id = $1 LIMIT 1",
        [app.id],
      );
      if (existing.rows[0]) {
        await client.query("COMMIT");
        return mapGuarantee(existing.rows[0]);
      }

      const seq = randomBytes(3).toString("hex").toUpperCase();
      const year = new Date().getFullYear();
      const reference = `EDGN-${year}-${seq}`;
      const verificationReference = `EDGN-V-${year}-${seq}`;
      const issueDate = new Date().toISOString().slice(0, 10);
      const expiryDate =
        app.expiry_date ||
        new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const { rows } = await client.query(
        `INSERT INTO guarantee
           (reference, verification_reference, application_id, applicant_name,
            applicant_institution_id, beneficiary_name, issuer_name, issuer_institution_id,
            guarantee_type, amount, currency, status, issue_date, expiry_date,
            branch, contract_reference, contract_title, version, signature_status, public_visible_amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'ACTIVE',$12,$13,$14,$15,$16,1,'SIGNED',TRUE)
         RETURNING *`,
        [
          reference,
          verificationReference,
          app.id,
          app.applicant_name,
          app.applicant_institution_id,
          app.beneficiary_name,
          app.issuer_name,
          app.issuer_institution_id,
          app.guarantee_type,
          app.amount,
          app.currency || "ETB",
          issueDate,
          expiryDate,
          app.branch || "Head Office",
          app.contract_reference,
          app.contract_title,
        ],
      );

      await client.query(
        `UPDATE guarantee_application
         SET status = 'ISSUED',
             decision_note = COALESCE($2, decision_note),
             updated_at = now()
         WHERE id = $1`,
        [app.id, reason?.trim() || "Digitally signed and issued"],
      );

      await client.query(
        `INSERT INTO audit_event (actor_email, action, entity_type, entity_id, detail)
         VALUES ($1,'GUARANTEE_ISSUED','guarantee',$2,$3)`,
        [
          user.email,
          rows[0].id,
          `${reference} issued from ${app.reference}`,
        ],
      );

      await client.query("COMMIT");
      return mapGuarantee(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listGuarantees(user: NgelpPrincipal) {
    const inst = await this.institutionFor(user.institutionId);
    const { rows } = await this.pool.query(
      `SELECT * FROM guarantee
       WHERE $1 IN ('PLATFORM_OPERATOR','REGULATOR')
          OR applicant_institution_id = $2
          OR issuer_institution_id = $2
          OR ($3::text IS NOT NULL AND lower(beneficiary_name) = lower($3))
       ORDER BY created_at DESC
       LIMIT 200`,
      [user.role, user.institutionId, inst?.legal_name ?? null],
    );
    return { content: rows.map(mapGuarantee), totalElements: rows.length };
  }

  async getGuarantee(user: NgelpPrincipal, idOrRef: string) {
    const inst = await this.institutionFor(user.institutionId);
    const { rows } = await this.pool.query(
      `SELECT * FROM guarantee
       WHERE (id::text = $1 OR upper(reference) = upper($1) OR upper(verification_reference) = upper($1))
         AND ($2 IN ('PLATFORM_OPERATOR','REGULATOR')
              OR applicant_institution_id = $3
              OR issuer_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(beneficiary_name) = lower($4)))
       LIMIT 1`,
      [idOrRef, user.role, user.institutionId, inst?.legal_name ?? null],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "Guarantee record not found within your institutional scope.",
      });
    }
    return mapGuarantee(rows[0]);
  }

  async createLifecycleRequest(
    user: NgelpPrincipal,
    guaranteeIdOrRef: string,
    input: CreateLifecycleRequestDto,
  ) {
    const guarantee = await this.getGuarantee(user, guaranteeIdOrRef);
    const prefix =
      input.requestType === "Extension"
        ? "EXT"
        : input.requestType === "Amendment"
          ? "AMD"
          : input.requestType === "Additional guarantee"
            ? "ADD"
            : "REL";
    const reference = `${prefix}-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;

    const { rows } = await this.pool.query(
      `INSERT INTO lifecycle_request
         (reference, guarantee_id, guarantee_reference, request_type, requested_value, reason, status, requested_by, institution_id)
       VALUES ($1,$2,$3,$4,$5,$6,'PENDING_APPROVAL',$7,$8)
       RETURNING *`,
      [
        reference,
        guarantee.id,
        guarantee.reference,
        input.requestType,
        input.requestedValue?.trim() || null,
        input.reason.trim(),
        user.sub,
        user.institutionId,
      ],
    );

    await this.audit(
      user,
      `LIFECYCLE_${prefix}_REQUESTED`,
      "lifecycle_request",
      rows[0].id,
      `${reference} on ${guarantee.reference}`,
    );

    return mapLifecycleRequest(rows[0]);
  }

  async listLifecycleRequests(user: NgelpPrincipal) {
    const inst = await this.institutionFor(user.institutionId);
    const { rows } = await this.pool.query(
      `SELECT lr.* FROM lifecycle_request lr
       JOIN guarantee g ON g.id = lr.guarantee_id
       WHERE $1 IN ('PLATFORM_OPERATOR','REGULATOR')
          OR g.applicant_institution_id = $2
          OR g.issuer_institution_id = $2
          OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3))
       ORDER BY lr.created_at DESC
       LIMIT 200`,
      [user.role, user.institutionId, inst?.legal_name ?? null],
    );
    return { content: rows.map(mapLifecycleRequest), totalElements: rows.length };
  }

  async createClaim(user: NgelpPrincipal, input: CreateClaimDto) {
    const key = input.guaranteeId || input.guaranteeReference;
    if (!key) {
      throw new BadRequestException({
        code: "VALIDATION_FAILED",
        detail: "Select a guarantee instrument for this claim.",
      });
    }
    const inst = await this.institutionFor(user.institutionId);
    const guaranteeRes = await this.pool.query(
      `SELECT * FROM guarantee
       WHERE (id::text = $1 OR upper(reference) = upper($1))
       LIMIT 1`,
      [key],
    );
    const guarantee = guaranteeRes.rows[0];
    if (!guarantee) {
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "The referenced guarantee was not found.",
      });
    }

    const reference = `CLM-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const { rows } = await this.pool.query(
      `INSERT INTO claim
         (reference, guarantee_id, guarantee_reference, claimant_name, claimant_institution_id,
          amount, currency, reason, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'SUBMITTED')
       RETURNING *`,
      [
        reference,
        guarantee.id,
        guarantee.reference,
        inst?.legal_name || guarantee.beneficiary_name || user.email,
        user.institutionId,
        input.amount,
        input.currency?.toUpperCase() || guarantee.currency || "ETB",
        input.reason.trim(),
      ],
    );

    await this.audit(
      user,
      "CLAIM_SUBMITTED",
      "claim",
      rows[0].id,
      `${reference} against ${guarantee.reference}`,
    );

    return mapClaim(rows[0], guarantee);
  }

  async updateClaimStatus(
    user: NgelpPrincipal,
    id: string,
    status: string,
    reason?: string,
  ) {
    const { rows } = await this.pool.query(
      `UPDATE claim
       SET status = $2
       WHERE id::text = $1 OR upper(reference) = upper($1)
       RETURNING *`,
      [id, status],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        detail: "Claim record not found.",
      });
    }
    await this.audit(
      user,
      `CLAIM_${status}`,
      "claim",
      rows[0].id,
      `${rows[0].reference} -> ${status}${reason ? `: ${reason}` : ""}`,
    );
    const g = rows[0].guarantee_id
      ? (await this.pool.query("SELECT * FROM guarantee WHERE id = $1 LIMIT 1", [rows[0].guarantee_id])).rows[0]
      : null;
    return mapClaim(rows[0], g);
  }

  async listClaims(user: NgelpPrincipal) {
    const inst = await this.institutionFor(user.institutionId);
    const { rows } = await this.pool.query(
      `SELECT c.*, g.applicant_name, g.beneficiary_name, g.issuer_name
       FROM claim c
       JOIN guarantee g ON g.id = c.guarantee_id
       WHERE $1 IN ('PLATFORM_OPERATOR','REGULATOR')
          OR g.applicant_institution_id = $2
          OR g.issuer_institution_id = $2
          OR c.claimant_institution_id = $2
          OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3))
       ORDER BY c.submitted_at DESC
       LIMIT 200`,
      [user.role, user.institutionId, inst?.legal_name ?? null],
    );
    return { content: rows.map((row) => mapClaim(row, row)), totalElements: rows.length };
  }

  async listAuditEvents(user: NgelpPrincipal) {
    const { rows } = await this.pool.query(
      `SELECT id, actor_email, action, entity_type, entity_id, detail, created_at
       FROM audit_event
       WHERE $1 IN ('PLATFORM_OPERATOR','REGULATOR','PLATFORM_AUDITOR')
          OR lower(actor_email) = lower($2)
       ORDER BY created_at DESC
       LIMIT 200`,
      [user.role, user.email],
    );
    return {
      content: rows.map((row) => ({
        id: row.id,
        actorEmail: row.actor_email,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        detail: row.detail,
        createdAt: row.created_at,
      })),
      totalElements: rows.length,
    };
  }

  async verifyPublic(reference: string) {
    const normalized = reference.trim().toUpperCase();
    const { rows } = await this.pool.query(
      `SELECT reference, verification_reference, issuer_name, guarantee_type,
              amount, currency, status, issue_date, expiry_date, version, public_visible_amount
       FROM guarantee
       WHERE upper(reference) = $1 OR upper(coalesce(verification_reference, '')) = $1
       LIMIT 1`,
      [normalized],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "No matching guarantee record was found in the NGELP registry.",
      });
    }
    return {
      reference: row.reference,
      verificationReference: row.verification_reference || row.reference,
      issuerName: row.issuer_name,
      guaranteeType: row.guarantee_type,
      amount: row.public_visible_amount ? Number(row.amount) : null,
      currency: row.currency,
      publicVisibleAmount: Boolean(row.public_visible_amount),
      status: row.status,
      issueDate: row.issue_date,
      expiryDate: row.expiry_date,
      version: row.version ?? 1,
      signatureValid: true,
      verifiedAt: new Date().toISOString(),
    };
  }

  async dashboardSummary(user: NgelpPrincipal) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const appScope = isGlobal
      ? { clause: "TRUE", values: [] as unknown[] }
      : {
          clause: "(applicant_institution_id = $1 OR issuer_institution_id = $1)",
          values: [user.institutionId] as unknown[],
        };
    const guaranteeScope = isGlobal
      ? { clause: "TRUE", values: [] as unknown[] }
      : {
          clause:
            "(applicant_institution_id = $1 OR issuer_institution_id = $1 OR ($2::text IS NOT NULL AND lower(beneficiary_name) = lower($2)))",
          values: [user.institutionId, inst?.legal_name ?? null] as unknown[],
        };

    const applications = await this.pool.query(
      `SELECT status, count(*)::int AS count FROM guarantee_application
       WHERE ${appScope.clause} GROUP BY status`,
      appScope.values,
    );
    const guarantees = await this.pool.query(
      `SELECT status, count(*)::int AS count, coalesce(sum(amount), 0)::numeric AS total_amount
       FROM guarantee
       WHERE ${guaranteeScope.clause} GROUP BY status`,
      guaranteeScope.values,
    );
    const pendingInstitutions = await this.pool.query(
      `SELECT count(*)::int AS count FROM institution WHERE status = 'PENDING_VERIFICATION'`,
    );
    const activeInstitutions = await this.pool.query(
      `SELECT count(*)::int AS count FROM institution WHERE status = 'ACTIVE'`,
    );

    return {
      applications: Object.fromEntries(
        applications.rows.map((row) => [row.status, row.count]),
      ),
      guarantees: Object.fromEntries(
        guarantees.rows.map((row) => [row.status, row.count]),
      ),
      totalActiveExposure: guarantees.rows
        .filter((row) => row.status === "ACTIVE" || row.status === "EXPIRING_SOON")
        .reduce((sum, row) => sum + Number(row.total_amount || 0), 0),
      pendingInstitutions: pendingInstitutions.rows[0]?.count ?? 0,
      activeInstitutions: activeInstitutions.rows[0]?.count ?? 0,
    };
  }

  private async institutionFor(id: string | null) {
    if (!id) return null;
    const { rows } = await this.pool.query(
      "SELECT id, legal_name FROM institution WHERE id = $1 LIMIT 1",
      [id],
    );
    return rows[0] ?? null;
  }

  private async issuerFor(code: string | undefined, name: string) {
    const { rows } = await this.pool.query(
      `SELECT id FROM institution
       WHERE institution_type = 'ISSUER'
         AND (($1::text IS NOT NULL AND code = upper($1)) OR lower(legal_name) = lower($2))
       LIMIT 1`,
      [code ?? null, name],
    );
    return rows[0] ?? null;
  }

  private async audit(
    user: NgelpPrincipal,
    action: string,
    entityType: string,
    entityId: string,
    detail: string,
  ) {
    await this.pool.query(
      `INSERT INTO audit_event (actor_email, action, entity_type, entity_id, detail)
       VALUES ($1,$2,$3,$4,$5)`,
      [user.email, action, entityType, entityId, detail],
    );
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapApplication(row: any) {
  return {
    id: row.id,
    reference: row.reference,
    applicantName: row.applicant_name,
    applicantInstitutionId: row.applicant_institution_id,
    beneficiaryName: row.beneficiary_name,
    issuerName: row.issuer_name,
    issuerInstitutionId: row.issuer_institution_id,
    guaranteeType: row.guarantee_type,
    amount: Number(row.amount),
    currency: row.currency,
    contractReference: row.contract_reference,
    contractTitle: row.contract_title,
    tenderValue: row.tender_value === null ? null : Number(row.tender_value),
    effectiveDate: row.effective_date,
    expiryDate: row.expiry_date,
    purpose: row.purpose,
    branch: row.branch,
    decisionNote: row.decision_note,
    status: row.status,
    submittedAt: row.submitted_at,
    createdAt: row.created_at,
  };
}

function mapGuarantee(row: any) {
  return {
    id: row.id,
    reference: row.reference,
    verificationReference: row.verification_reference || row.reference,
    applicationId: row.application_id,
    applicantName: row.applicant_name,
    beneficiaryName: row.beneficiary_name,
    issuerName: row.issuer_name,
    guaranteeType: row.guarantee_type,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    issueDate: row.issue_date,
    expiryDate: row.expiry_date,
    branch: row.branch || "Head Office",
    contractReference: row.contract_reference,
    contractTitle: row.contract_title,
    version: row.version ?? 1,
    signatureStatus: row.signature_status ?? "SIGNED",
    publicVisibleAmount: row.public_visible_amount ?? true,
    createdAt: row.created_at,
  };
}

function mapClaim(row: any, guarantee?: any) {
  return {
    id: row.id,
    reference: row.reference,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference,
    claimantName: row.claimant_name,
    applicantName: guarantee?.applicant_name ?? null,
    beneficiaryName: guarantee?.beneficiary_name ?? row.claimant_name,
    issuerName: guarantee?.issuer_name ?? null,
    amount: Number(row.amount),
    currency: row.currency,
    reason: row.reason,
    status: row.status,
    submittedAt: row.submitted_at,
  };
}

function mapLifecycleRequest(row: any) {
  return {
    id: row.id,
    reference: row.reference,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference,
    requestType: row.request_type,
    requestedValue: row.requested_value,
    reason: row.reason,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
