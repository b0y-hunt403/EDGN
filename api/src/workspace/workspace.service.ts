import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import {
  ClaimSettlementDto,
  CollateralDto,
  CreateApplicationDto,
  CreateClaimDto,
  CreateDisputeDto,
  CreateLifecycleRequestDto,
  DischargeGuaranteeDto,
  DisputeDecisionDto,
  DisputeEvidenceDto,
  DisputeMessageDto,
  IssueGuaranteeDto,
  LifecycleDecisionDto,
} from "./workspace.dto";

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["UNDER_REVIEW", "MORE_INFORMATION_REQUIRED", "REJECTED", "WITHDRAWN"],
  UNDER_REVIEW: ["MORE_INFORMATION_REQUIRED", "PENDING_CHECKER", "REJECTED"],
  MORE_INFORMATION_REQUIRED: ["UNDER_REVIEW", "SUBMITTED", "WITHDRAWN"],
  PENDING_CHECKER: ["UNDER_REVIEW", "PENDING_APPROVER", "APPROVED", "REJECTED"],
  PENDING_APPROVER: ["UNDER_REVIEW", "APPROVED", "PENDING_SIGNATURE", "REJECTED"],
  APPROVED: ["PENDING_SIGNATURE", "ISSUED", "REJECTED"],
  PENDING_SIGNATURE: ["ISSUED", "REJECTED"],
};

const MAKER_ROLES = new Set(["ISSUER_MAKER", "INSTITUTION_ADMIN"]);
const CHECKER_ROLES = new Set(["ISSUER_CHECKER"]);
const APPROVER_ROLES = new Set(["ISSUER_APPROVER", "ISSUER_SIGNATORY"]);

@Injectable()
export class WorkspaceService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async listProducts() {
    const { rows } = await this.pool.query(
      `SELECT p.*,
              (SELECT json_agg(rv ORDER BY rv.version_no DESC)
               FROM product_rule_version rv WHERE rv.product_id = p.id) AS rule_versions
       FROM guarantee_product p
       ORDER BY p.name ASC`,
    );
    return { content: rows, totalElements: rows.length };
  }

  async createApplication(
    user: NgelpPrincipal,
    input: CreateApplicationDto,
    idempotencyKey?: string,
    correlationId?: string,
  ) {
    if (user.role === "REGULATOR") {
      throw new ForbiddenException({
        code: "READ_ONLY_ROLE",
        detail: "Regulator accounts cannot create applications.",
      });
    }

    if (idempotencyKey) {
      const existingIdem = await this.checkIdempotency(
        idempotencyKey,
        user.sub,
        "POST",
        "/api/v1/applications",
      );
      if (existingIdem) return existingIdem;
    }

    if (input.effectiveDate && input.expiryDate && input.expiryDate <= input.effectiveDate) {
      throw new BadRequestException({
        code: "INVALID_VALIDITY_DATES",
        detail: "Expiry date must be later than effective date.",
      });
    }

    const reference = `APP-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const applicant = await this.institutionFor(user.institutionId);
    const issuer = await this.issuerFor(input.issuerCode, input.issuerName);
    if (!issuer) {
      throw new BadRequestException({
        code: "ISSUER_NOT_FOUND",
        detail: "Select an active registered issuing institution.",
      });
    }

    const beneficiaryInst = await this.institutionByName(input.beneficiaryName);
    const product = await this.resolveProduct(input.productCode, input.guaranteeType);
    const status = input.initialStatus === "DRAFT" ? "DRAFT" : "SUBMITTED";
    const riskLevel = input.amount >= 10_000_000 ? "HIGH" : input.amount >= 3_000_000 ? "MEDIUM" : "LOW";

    // Duplicate contract/type/amount warning detection (SRS 4.18)
    const dupCheck = input.contractReference
      ? await this.pool.query<{ reference: string }>(
          `SELECT reference FROM guarantee_application
           WHERE contract_reference = $1
             AND guarantee_type = $2
             AND amount = $3
             AND status NOT IN ('REJECTED', 'WITHDRAWN')
           LIMIT 1`,
          [input.contractReference.trim(), input.guaranteeType, input.amount],
        )
      : { rows: [] };

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        `INSERT INTO guarantee_application
           (reference, product_id, product_code, applicant_name, applicant_institution_id,
            beneficiary_name, beneficiary_institution_id, issuer_name, issuer_institution_id,
            guarantee_type, amount, currency, contract_reference, contract_title,
            tender_reference, procurement_reference, tender_value, effective_date, expiry_date,
            purpose, branch, status, risk_level, submitted_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
         RETURNING *`,
        [
          reference,
          product?.id ?? null,
          product?.code ?? input.productCode ?? null,
          input.applicantName?.trim() || applicant?.legal_name || user.email,
          user.institutionId,
          input.beneficiaryName.trim(),
          beneficiaryInst?.id ?? null,
          issuer.legal_name,
          issuer.id,
          input.guaranteeType,
          input.amount,
          input.currency?.toUpperCase() || "ETB",
          input.contractReference?.trim() || null,
          input.contractTitle?.trim() || null,
          input.tenderReference?.trim() || null,
          input.procurementReference?.trim() || null,
          input.tenderValue ?? null,
          input.effectiveDate || null,
          input.expiryDate || null,
          input.purpose?.trim() || null,
          input.branch?.trim() || "Head Office",
          status,
          riskLevel,
          user.sub,
        ],
      );

      const appRow = rows[0];
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          tenantId: user.tenantId ?? null,
          action: status === "DRAFT" ? "APPLICATION_DRAFT_SAVED" : "APPLICATION_SUBMITTED",
          entityType: "guarantee_application",
          entityId: appRow.id,
          detail: `${reference} (${input.guaranteeType}, ${input.amount} ${appRow.currency})${dupCheck.rows[0] ? ` [DUPLICATE_WARNING: matches ${dupCheck.rows[0].reference}]` : ""}`,
          correlationId,
          resultingState: status,
        },
        client,
      );

      if (status === "SUBMITTED") {
        await this.notifications.emitForInstitution(
          issuer.id,
          {
            category: "workflow",
            title: "New guarantee application received",
            message: `${reference} from ${appRow.applicant_name} for ${appRow.currency} ${Number(appRow.amount).toLocaleString()} is ready for maker review.`,
            href: `/bank/applications/${appRow.id}/maker`,
            entityType: "guarantee_application",
            entityId: appRow.id,
          },
          client,
        );
      }

      const mapped = {
        ...mapApplication(appRow),
        duplicateWarning: dupCheck.rows[0]?.reference ?? null,
      };

      if (idempotencyKey) {
        await this.saveIdempotency(
          client,
          idempotencyKey,
          user.sub,
          "POST",
          "/api/v1/applications",
          input,
          201,
          mapped,
        );
      }

      await client.query("COMMIT");
      return mapped;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listApplications(
    user: NgelpPrincipal,
    query: { status?: string; search?: string; guaranteeType?: string; page?: number; size?: number } = {},
  ) {
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const inst = await this.institutionFor(user.institutionId);
    const conditions: string[] = [
      `($1::boolean
        OR ga.applicant_institution_id = $2
        OR ga.issuer_institution_id = $2
        OR ga.beneficiary_institution_id = $2
        OR ($3::text IS NOT NULL AND lower(ga.beneficiary_name) = lower($3)))`,
    ];
    const values: unknown[] = [isGlobal, user.institutionId, inst?.legal_name ?? null];

    if (query.status) {
      values.push(query.status);
      conditions.push(`ga.status = $${values.length}`);
    }
    if (query.guaranteeType) {
      values.push(query.guaranteeType);
      conditions.push(`ga.guarantee_type = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(ga.reference) LIKE $${values.length}
          OR lower(ga.applicant_name) LIKE $${values.length}
          OR lower(ga.beneficiary_name) LIKE $${values.length}
          OR lower(coalesce(ga.contract_reference, '')) LIKE $${values.length})`,
      );
    }

    const where = conditions.join(" AND ");
    const limit = Math.min(Math.max(query.size ?? 50, 1), 200);
    const offset = Math.max(query.page ?? 0, 0) * limit;

    const countRes = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM guarantee_application ga WHERE ${where}`,
      values,
    );

    const { rows } = await this.pool.query(
      `SELECT ga.* FROM guarantee_application ga
       WHERE ${where}
       ORDER BY ga.submitted_at DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset],
    );

    return {
      content: rows.map(mapApplication),
      totalElements: countRes.rows[0]?.count ?? rows.length,
      page: query.page ?? 0,
      size: limit,
    };
  }

  async getApplication(user: NgelpPrincipal, id: string) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT * FROM guarantee_application
       WHERE (id::text = $1 OR upper(reference) = upper($1))
         AND ($2::boolean
              OR applicant_institution_id = $3
              OR issuer_institution_id = $3
              OR beneficiary_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(beneficiary_name) = lower($4)))
       LIMIT 1`,
      [id, isGlobal, user.institutionId, inst?.legal_name ?? null],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        detail: "The application was not found or is outside your institution.",
      });
    }
    const app = rows[0];
    const [reviews, decisions, collateral, docs] = await Promise.all([
      this.pool.query(
        `SELECT r.*, u.full_name AS reviewer_name, u.email AS reviewer_email
         FROM application_review r
         LEFT JOIN platform_user u ON u.id = r.reviewer_user_id
         WHERE r.application_id = $1 ORDER BY r.created_at DESC`,
        [app.id],
      ),
      this.pool.query(
        `SELECT d.*, u.full_name AS decided_by_name
         FROM issuer_decision d
         LEFT JOIN platform_user u ON u.id = d.decided_by_user_id
         WHERE d.application_id = $1 ORDER BY d.created_at DESC`,
        [app.id],
      ),
      this.pool.query(
        "SELECT * FROM collateral_record WHERE application_id = $1 ORDER BY created_at DESC",
        [app.id],
      ),
      this.pool.query(
        `SELECT id, category, original_filename, mime_type, size_bytes, sha256_hash, version_no, created_at
         FROM document WHERE entity_type = 'APPLICATION' AND entity_id = $1 ORDER BY created_at DESC`,
        [app.id],
      ),
    ]);

    return {
      ...mapApplication(app),
      reviews: reviews.rows,
      decisions: decisions.rows,
      collateral: collateral.rows,
      documents: docs.rows,
    };
  }

  async transitionApplication(
    user: NgelpPrincipal,
    id: string,
    targetStatus: string,
    reason?: string,
    issuerDecisionReference?: string,
    correlationId?: string,
  ) {
    // Platform operators and regulators NEVER make underwriting/issuer decisions
    if (user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR") {
      throw new ForbiddenException({
        code: "AUTHORITY_BOUNDARY_VIOLATION",
        detail: "Platform operators and regulators do not have issuer underwriting or approval authority.",
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appRes = await client.query(
        `SELECT * FROM guarantee_application
         WHERE (id::text = $1 OR upper(reference) = upper($1))
           AND (applicant_institution_id = $2 OR issuer_institution_id = $2)
         FOR UPDATE`,
        [id, user.institutionId],
      );
      const current = appRes.rows[0];
      if (!current) {
        throw new NotFoundException({
          code: "NOT_FOUND",
          detail: "Application not found within your institutional scope.",
        });
      }

      if (current.status === "ISSUED" || current.status === "REJECTED" || current.status === "WITHDRAWN") {
        throw new ConflictException({
          code: "INVALID_STATE_TRANSITION",
          detail: `Application ${current.reference} is already ${current.status.toLowerCase()} and cannot transition.`,
        });
      }

      const validNext = ALLOWED_TRANSITIONS[current.status] ?? [];
      if (!validNext.includes(targetStatus)) {
        throw new ConflictException({
          code: "INVALID_STATE_TRANSITION",
          detail: `Cannot transition application from ${current.status} to ${targetStatus}.`,
        });
      }

      if (
        ["REJECTED", "MORE_INFORMATION_REQUIRED"].includes(targetStatus) &&
        (!reason || reason.trim().length < 3)
      ) {
        throw new BadRequestException({
          code: "REASON_REQUIRED",
          detail: "Provide a recorded reason for rejection or additional information requests.",
        });
      }

      // Role & tenant boundary + Separation of Duties (SoD)
      let stage = "APPLICANT";
      let setMaker = false;
      let setChecker = false;
      let setApprover = false;

      if (targetStatus === "SUBMITTED" || targetStatus === "WITHDRAWN") {
        if (user.role !== "APPLICANT" || current.applicant_institution_id !== user.institutionId) {
          throw new ForbiddenException({
            code: "FORBIDDEN",
            detail: "Only the owning applicant organization can submit or withdraw this application.",
          });
        }
      } else if (
        current.status === "MORE_INFORMATION_REQUIRED" &&
        targetStatus === "UNDER_REVIEW" &&
        user.role === "APPLICANT"
      ) {
        if (current.applicant_institution_id !== user.institutionId) {
          throw new ForbiddenException({ code: "FORBIDDEN", detail: "Cross-tenant access denied." });
        }
        stage = "APPLICANT_RESPONSE";
      } else {
        // Issuer workflow transition: must belong to issuer_institution_id
        if (current.issuer_institution_id !== user.institutionId) {
          throw new ForbiddenException({
            code: "CROSS_TENANT_DENIED",
            detail: "Only the designated issuing institution can review or decide this application.",
          });
        }

        if (targetStatus === "UNDER_REVIEW" && current.status === "SUBMITTED") {
          if (!MAKER_ROLES.has(user.role)) {
            throw new ForbiddenException({ code: "FORBIDDEN", detail: "Issuer Maker role required." });
          }
          stage = "MAKER";
          setMaker = true;
        } else if (targetStatus === "MORE_INFORMATION_REQUIRED") {
          if (!MAKER_ROLES.has(user.role) && !CHECKER_ROLES.has(user.role)) {
            throw new ForbiddenException({ code: "FORBIDDEN", detail: "Issuer Maker or Checker role required." });
          }
          stage = MAKER_ROLES.has(user.role) ? "MAKER" : "CHECKER";
          if (stage === "MAKER") setMaker = true;
        } else if (targetStatus === "PENDING_CHECKER") {
          if (!MAKER_ROLES.has(user.role)) {
            throw new ForbiddenException({ code: "FORBIDDEN", detail: "Issuer Maker role required to submit to checker." });
          }
          stage = "MAKER";
          setMaker = true;
        } else if (targetStatus === "PENDING_APPROVER" || (targetStatus === "UNDER_REVIEW" && current.status === "PENDING_CHECKER")) {
          if (!CHECKER_ROLES.has(user.role)) {
            throw new ForbiddenException({ code: "FORBIDDEN", detail: "Issuer Checker role required." });
          }
          if (current.maker_user_id && current.maker_user_id === user.sub) {
            throw new ForbiddenException({
              code: "SEPARATION_OF_DUTIES_VIOLATION",
              detail: "Maker cannot perform checker review on their own transaction.",
            });
          }
          stage = "CHECKER";
          setChecker = true;
        } else if (targetStatus === "APPROVED" || targetStatus === "PENDING_SIGNATURE") {
          if (current.status === "PENDING_CHECKER" && CHECKER_ROLES.has(user.role)) {
            if (current.maker_user_id && current.maker_user_id === user.sub) {
              throw new ForbiddenException({
                code: "SEPARATION_OF_DUTIES_VIOLATION",
                detail: "Maker cannot approve their own submission.",
              });
            }
            stage = "CHECKER";
            setChecker = true;
          } else if (APPROVER_ROLES.has(user.role) || CHECKER_ROLES.has(user.role)) {
            if (
              (current.maker_user_id && current.maker_user_id === user.sub) ||
              (current.checker_user_id && current.checker_user_id === user.sub && APPROVER_ROLES.has(user.role))
            ) {
              throw new ForbiddenException({
                code: "SEPARATION_OF_DUTIES_VIOLATION",
                detail: "Approver cannot approve a transaction they prepared or checked.",
              });
            }
            stage = "APPROVER";
            setApprover = true;
          } else {
            throw new ForbiddenException({
              code: "FORBIDDEN",
              detail: "Issuer Checker or Approver authority is required.",
            });
          }
        } else if (targetStatus === "REJECTED") {
          if (!MAKER_ROLES.has(user.role) && !CHECKER_ROLES.has(user.role) && !APPROVER_ROLES.has(user.role)) {
            throw new ForbiddenException({ code: "FORBIDDEN", detail: "Issuer review role required to reject." });
          }
          if (current.maker_user_id === user.sub && current.status !== "SUBMITTED" && current.status !== "UNDER_REVIEW") {
            throw new ForbiddenException({
              code: "SEPARATION_OF_DUTIES_VIOLATION",
              detail: "Maker cannot perform independent stage rejection on their own submission.",
            });
          }
          stage = CHECKER_ROLES.has(user.role)
            ? "CHECKER"
            : APPROVER_ROLES.has(user.role)
              ? "APPROVER"
              : "MAKER";
        }
      }

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET status = $2,
             decision_note = COALESCE($3, decision_note),
             maker_user_id = CASE WHEN $4::boolean THEN $5 ELSE maker_user_id END,
             checker_user_id = CASE WHEN $6::boolean THEN $5 ELSE checker_user_id END,
             approver_user_id = CASE WHEN $7::boolean THEN $5 ELSE approver_user_id END,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
          current.id,
          targetStatus,
          reason?.trim() || null,
          setMaker,
          user.sub,
          setChecker,
          setApprover,
        ],
      );

      await client.query(
        `INSERT INTO application_review
           (application_id, institution_id, stage, reviewer_user_id, decision, comments, correlation_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          current.id,
          user.institutionId ?? current.issuer_institution_id,
          stage,
          user.sub,
          targetStatus,
          reason?.trim() || null,
          correlationId ?? null,
        ],
      );

      if (targetStatus === "APPROVED" || targetStatus === "REJECTED") {
        const decisionRef =
          issuerDecisionReference?.trim() ||
          `DEC-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
        await client.query(
          `INSERT INTO issuer_decision
             (application_id, institution_id, decision, decided_by_user_id, decision_reference,
              approved_amount, currency, reason, rule_version)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'SRS-v6.1')`,
          [
            current.id,
            current.issuer_institution_id,
            targetStatus,
            user.sub,
            decisionRef,
            targetStatus === "APPROVED" ? current.amount : 0,
            current.currency || "ETB",
            reason?.trim() || `Decision recorded by ${user.role}`,
          ],
        );
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: `APPLICATION_${targetStatus}`,
          entityType: "guarantee_application",
          entityId: current.id,
          detail: `${current.reference}: ${current.status} -> ${targetStatus}${reason ? ` (${reason})` : ""}`,
          correlationId,
          previousState: current.status,
          resultingState: targetStatus,
        },
        client,
      );

      // Emit targeted notifications
      if (targetStatus === "MORE_INFORMATION_REQUIRED" || targetStatus === "REJECTED" || targetStatus === "APPROVED") {
        await this.notifications.emitForInstitution(
          current.applicant_institution_id,
          {
            category: "workflow",
            title: `Application ${targetStatus.toLowerCase().replaceAll("_", " ")}`,
            message: `${current.reference} updated to ${targetStatus}${reason ? `: ${reason}` : "."}`,
            href: `/applicant/applications/${current.id}`,
            entityType: "guarantee_application",
            entityId: current.id,
          },
          client,
        );
      }

      await client.query("COMMIT");
      return mapApplication(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async recordCollateral(user: NgelpPrincipal, applicationId: string, input: CollateralDto) {
    if (!MAKER_ROLES.has(user.role) && !APPROVER_ROLES.has(user.role) && !CHECKER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized issuer officers can record collateral.",
      });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appRes = await client.query(
        `SELECT id, issuer_institution_id, currency, reference FROM guarantee_application
         WHERE (id::text = $1 OR upper(reference) = upper($1))
           AND issuer_institution_id = $2
         LIMIT 1`,
        [applicationId, user.institutionId],
      );
      const app = appRes.rows[0];
      if (!app) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Application not found in your issuing institution." });
      }

      const { rows } = await client.query(
        `INSERT INTO collateral_record
           (application_id, institution_id, collateral_type, required_amount, confirmed_amount,
            currency, bank_reference, status, confirmed_by, confirmed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $8 IN ('RESERVED','FULLY_RESERVED') THEN now() ELSE NULL END)
         RETURNING *`,
        [
          app.id,
          user.institutionId,
          input.collateralType,
          input.requiredAmount,
          input.confirmedAmount,
          app.currency || "ETB",
          input.bankReference?.trim() || null,
          input.status,
          user.sub,
        ],
      );

      await client.query(
        `UPDATE guarantee_application
         SET collateral_status = $2, collateral_amount = $3, updated_at = now()
         WHERE id = $1`,
        [app.id, input.status, input.confirmedAmount],
      );

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "COLLATERAL_RECORDED",
          entityType: "collateral_record",
          entityId: rows[0].id,
          detail: `${app.reference}: ${input.status} (${input.confirmedAmount} ${app.currency})`,
        },
        client,
      );
      await client.query("COMMIT");
      return rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async issueGuarantee(
    user: NgelpPrincipal,
    input: IssueGuaranteeDto,
    idempotencyKey?: string,
    correlationId?: string,
  ) {
    // Strictly issuer approver/signatory only — NEVER platform operator
    if (!APPROVER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "AUTHORITY_BOUNDARY_VIOLATION",
        detail: "Only an authorized Issuer Approver or Signatory may sign and issue a guarantee instrument.",
      });
    }

    if (idempotencyKey) {
      const existing = await this.checkIdempotency(
        idempotencyKey,
        user.sub,
        "POST",
        "/api/v1/guarantees/issue",
      );
      if (existing) return existing;
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appResult = await client.query(
        `SELECT * FROM guarantee_application
         WHERE (id::text = $1 OR upper(reference) = upper($1))
           AND issuer_institution_id = $2
         FOR UPDATE`,
        [input.applicationId, user.institutionId],
      );
      const app = appResult.rows[0];
      if (!app) {
        throw new NotFoundException({
          code: "NOT_FOUND",
          detail: "Application not found within your issuing institution.",
        });
      }

      if (!["APPROVED", "PENDING_SIGNATURE", "ISSUED"].includes(app.status)) {
        throw new ConflictException({
          code: "APPROVAL_REQUIRED",
          detail: `Application ${app.reference} must be approved before issuance (current status: ${app.status}).`,
        });
      }

      if (app.maker_user_id === user.sub) {
        throw new ForbiddenException({
          code: "SEPARATION_OF_DUTIES_VIOLATION",
          detail: "The Maker who prepared this application cannot sign and issue the final instrument.",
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
      const effectiveDate = app.effective_date || issueDate;
      const expiryDate =
        app.expiry_date ||
        new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const issuerGuaranteeNo = input.issuerGuaranteeNumber?.trim() || `BG-${year}-${seq}`;
      const issuerConfRef =
        input.issuerConfirmationReference?.trim() || `ISS-CONF-${year}-${seq}`;

      const canonicalDoc = JSON.stringify({
        reference,
        issuerGuaranteeNo,
        issuerConfRef,
        applicant: app.applicant_name,
        beneficiary: app.beneficiary_name,
        issuer: app.issuer_name,
        type: app.guarantee_type,
        amount: Number(app.amount),
        currency: app.currency || "ETB",
        issueDate,
        expiryDate,
        contractReference: app.contract_reference,
      });
      const documentHash = createHash("sha256").update(canonicalDoc).digest("hex");

      const { rows } = await client.query(
        `INSERT INTO guarantee
           (reference, verification_reference, application_id, product_id, issuer_guarantee_number,
            issuer_confirmation_ref, applicant_name, applicant_institution_id, beneficiary_name,
            beneficiary_institution_id, issuer_name, issuer_institution_id, guarantee_type, amount,
            currency, status, discharge_status, issue_date, effective_date, expiry_date, branch,
            contract_reference, contract_title, version, signature_status, document_hash,
            signed_by_user_id, signed_at, public_visible_amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'ACTIVE','NOT_DISCHARGED',
                 $16,$17,$18,$19,$20,$21,1,'SIGNED',$22,$23,now(),TRUE)
         RETURNING *`,
        [
          reference,
          verificationReference,
          app.id,
          app.product_id,
          issuerGuaranteeNo,
          issuerConfRef,
          app.applicant_name,
          app.applicant_institution_id,
          app.beneficiary_name,
          app.beneficiary_institution_id,
          app.issuer_name,
          app.issuer_institution_id,
          app.guarantee_type,
          app.amount,
          app.currency || "ETB",
          issueDate,
          effectiveDate,
          expiryDate,
          app.branch || "Head Office",
          app.contract_reference,
          app.contract_title,
          documentHash,
          user.sub,
        ],
      );
      const guaranteeRow = rows[0];

      await client.query(
        `INSERT INTO guarantee_version
           (guarantee_id, version_no, change_type, amount, effective_date, expiry_date,
            terms_snapshot, document_hash, signed_by_user_id, reason)
         VALUES ($1, 1, 'ISSUANCE', $2, $3, $4, $5::jsonb, $6, $7, $8)`,
        [
          guaranteeRow.id,
          app.amount,
          effectiveDate,
          expiryDate,
          canonicalDoc,
          documentHash,
          user.sub,
          input.reason?.trim() || "Authorized issuance and digital signature",
        ],
      );

      await client.query(
        `UPDATE guarantee_application
         SET status = 'ISSUED',
             approver_user_id = COALESCE(approver_user_id, $3),
             decision_note = COALESCE($2, decision_note),
             updated_at = now()
         WHERE id = $1`,
        [app.id, input.reason?.trim() || "Digitally signed and issued", user.sub],
      );

      await client.query(
        `INSERT INTO application_review
           (application_id, institution_id, stage, reviewer_user_id, decision, comments, correlation_id)
         VALUES ($1,$2,'SIGNATORY',$3,'ISSUED',$4,$5)`,
        [
          app.id,
          user.institutionId,
          user.sub,
          `Issued as ${reference} (conf: ${issuerConfRef})`,
          correlationId ?? null,
        ],
      );

      // Record platform exchange fee reference (SRS 4.11)
      await client.query(
        `INSERT INTO platform_fee_record
           (reference, institution_id, guarantee_id, fee_type, amount, currency, billing_status, period_month)
         VALUES ($1,$2,$3,'ISSUANCE_EXCHANGE_FEE',$4,$5,'PENDING',$6)`,
        [
          `FEE-${year}-${seq}`,
          app.issuer_institution_id,
          guaranteeRow.id,
          Math.max(250, Math.round(Number(app.amount) * 0.0005 * 100) / 100),
          app.currency || "ETB",
          issueDate.slice(0, 7),
        ],
      );

      await this.notifications.emitForInstitution(
        app.applicant_institution_id,
        {
          category: "workflow",
          title: "Guarantee issued",
          message: `Guarantee ${reference} has been signed and registered by ${app.issuer_name}.`,
          href: `/applicant/guarantees/${guaranteeRow.id}`,
          entityType: "guarantee",
          entityId: guaranteeRow.id,
        },
        client,
      );
      await this.notifications.emitForInstitution(
        app.beneficiary_institution_id,
        {
          category: "workflow",
          title: "New guarantee received",
          message: `Guarantee ${reference} (${app.currency || "ETB"} ${Number(app.amount).toLocaleString()}) issued in your favour.`,
          href: `/beneficiary/guarantees/${guaranteeRow.id}`,
          entityType: "guarantee",
          entityId: guaranteeRow.id,
        },
        client,
      );

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "GUARANTEE_ISSUED",
          entityType: "guarantee",
          entityId: guaranteeRow.id,
          detail: `${reference} issued from ${app.reference} (hash:${documentHash.slice(0, 12)})`,
          correlationId,
          previousState: app.status,
          resultingState: "ACTIVE",
        },
        client,
      );

      const mapped = mapGuarantee(guaranteeRow);
      if (idempotencyKey) {
        await this.saveIdempotency(
          client,
          idempotencyKey,
          user.sub,
          "POST",
          "/api/v1/guarantees/issue",
          input,
          201,
          mapped,
        );
      }

      await client.query("COMMIT");
      return mapped;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listGuarantees(
    user: NgelpPrincipal,
    query: { status?: string; guaranteeType?: string; search?: string; page?: number; size?: number } = {},
  ) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const conditions: string[] = [
      `($1::boolean
        OR g.applicant_institution_id = $2
        OR g.issuer_institution_id = $2
        OR g.beneficiary_institution_id = $2
        OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3)))`,
    ];
    const values: unknown[] = [isGlobal, user.institutionId, inst?.legal_name ?? null];

    if (query.status) {
      values.push(query.status);
      conditions.push(`g.status = $${values.length}`);
    }
    if (query.guaranteeType) {
      values.push(query.guaranteeType);
      conditions.push(`g.guarantee_type = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(g.reference) LIKE $${values.length}
          OR lower(coalesce(g.verification_reference, '')) LIKE $${values.length}
          OR lower(g.applicant_name) LIKE $${values.length}
          OR lower(g.beneficiary_name) LIKE $${values.length}
          OR lower(coalesce(g.contract_reference, '')) LIKE $${values.length})`,
      );
    }

    const where = conditions.join(" AND ");
    const limit = Math.min(Math.max(query.size ?? 50, 1), 200);
    const offset = Math.max(query.page ?? 0, 0) * limit;

    const countRes = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM guarantee g WHERE ${where}`,
      values,
    );

    const { rows } = await this.pool.query(
      `SELECT g.* FROM guarantee g
       WHERE ${where}
       ORDER BY g.created_at DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset],
    );
    return {
      content: rows.map(mapGuarantee),
      totalElements: countRes.rows[0]?.count ?? rows.length,
      page: query.page ?? 0,
      size: limit,
    };
  }

  async getGuarantee(user: NgelpPrincipal, idOrRef: string) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT * FROM guarantee
       WHERE (id::text = $1 OR upper(reference) = upper($1) OR upper(coalesce(verification_reference, '')) = upper($1))
         AND ($2::boolean
              OR applicant_institution_id = $3
              OR issuer_institution_id = $3
              OR beneficiary_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(beneficiary_name) = lower($4)))
       LIMIT 1`,
      [idOrRef, isGlobal, user.institutionId, inst?.legal_name ?? null],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "Guarantee record not found within your institutional scope.",
      });
    }
    const g = rows[0];
    const [versions, lifecycleRequests, claims, disputes, docs, discharge] = await Promise.all([
      this.pool.query(
        `SELECT v.*, u.full_name AS signed_by_name
         FROM guarantee_version v
         LEFT JOIN platform_user u ON u.id = v.signed_by_user_id
         WHERE v.guarantee_id = $1 ORDER BY v.version_no DESC`,
        [g.id],
      ),
      this.pool.query(
        "SELECT * FROM lifecycle_request WHERE guarantee_id = $1 ORDER BY created_at DESC",
        [g.id],
      ),
      this.pool.query(
        "SELECT * FROM claim WHERE guarantee_id = $1 ORDER BY submitted_at DESC",
        [g.id],
      ),
      this.pool.query(
        "SELECT * FROM dispute WHERE guarantee_id = $1 ORDER BY created_at DESC",
        [g.id],
      ),
      this.pool.query(
        `SELECT id, category, original_filename, mime_type, size_bytes, sha256_hash, version_no, created_at
         FROM document WHERE entity_type = 'GUARANTEE' AND entity_id = $1 ORDER BY created_at DESC`,
        [g.id],
      ),
      this.pool.query(
        "SELECT * FROM discharge_record WHERE guarantee_id = $1 ORDER BY discharged_at DESC LIMIT 1",
        [g.id],
      ),
    ]);

    return {
      ...mapGuarantee(g),
      versions: versions.rows,
      lifecycleRequests: lifecycleRequests.rows.map(mapLifecycleRequest),
      claims: claims.rows.map((c) => mapClaim(c, g)),
      disputes: disputes.rows,
      documents: docs.rows,
      dischargeRecord: discharge.rows[0] ?? null,
    };
  }

  async createLifecycleRequest(
    user: NgelpPrincipal,
    guaranteeIdOrRef: string,
    input: CreateLifecycleRequestDto,
  ) {
    if (user.role === "REGULATOR" || user.role === "PLATFORM_OPERATOR") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only participating parties may submit lifecycle requests.",
      });
    }
    const guarantee = await this.getGuarantee(user, guaranteeIdOrRef);
    if (guarantee.dischargeStatus === "DISCHARGED") {
      throw new ConflictException({
        code: "GUARANTEE_DISCHARGED",
        detail: "Discharged guarantees cannot receive new lifecycle requests.",
      });
    }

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
         (reference, guarantee_id, guarantee_reference, request_type, requested_value,
          proposed_amount, proposed_expiry_date, reason, status, requested_by, institution_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PENDING_APPROVAL',$9,$10)
       RETURNING *`,
      [
        reference,
        guarantee.id,
        guarantee.reference,
        input.requestType,
        input.requestedValue?.trim() || null,
        input.proposedAmount ?? null,
        input.proposedExpiryDate || null,
        input.reason.trim(),
        user.sub,
        user.institutionId,
      ],
    );

    await this.notifications.emitForInstitution(
      guarantee.issuerInstitutionId,
      {
        category: "workflow",
        title: `${input.requestType} request submitted`,
        message: `${reference} on ${guarantee.reference}: ${input.reason}`,
        href: `/bank/guarantees/${guarantee.id}`,
        entityType: "lifecycle_request",
        entityId: rows[0].id,
      },
    );

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: `LIFECYCLE_${prefix}_REQUESTED`,
      entityType: "lifecycle_request",
      entityId: rows[0].id,
      detail: `${reference} on ${guarantee.reference}`,
      resultingState: "PENDING_APPROVAL",
    });

    return mapLifecycleRequest(rows[0]);
  }

  async decideLifecycleRequest(
    user: NgelpPrincipal,
    requestId: string,
    input: LifecycleDecisionDto,
  ) {
    if (!APPROVER_ROLES.has(user.role) && !CHECKER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized Issuer Checker or Approver may decide lifecycle requests.",
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const reqRes = await client.query(
        `SELECT lr.*, g.issuer_institution_id, g.applicant_institution_id, g.amount AS current_amount,
                g.expiry_date AS current_expiry, g.effective_date AS current_effective,
                g.issue_date, g.version AS current_version, g.reference AS g_ref
         FROM lifecycle_request lr
         JOIN guarantee g ON g.id = lr.guarantee_id
         WHERE lr.id::text = $1 OR upper(lr.reference) = upper($1)
         FOR UPDATE`,
        [requestId],
      );
      const reqRow = reqRes.rows[0];
      if (!reqRow) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Lifecycle request not found." });
      }
      if (reqRow.issuer_institution_id !== user.institutionId) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "Only the issuing institution may decide this lifecycle request.",
        });
      }
      if (reqRow.requested_by === user.sub) {
        throw new ForbiddenException({
          code: "SEPARATION_OF_DUTIES_VIOLATION",
          detail: "Requester cannot approve their own lifecycle request.",
        });
      }

      await client.query(
        `UPDATE lifecycle_request
         SET status = $2, approved_by = $3, decision_note = $4, decided_at = now(), updated_at = now()
         WHERE id = $1`,
        [reqRow.id, input.decision, user.sub, input.reason.trim()],
      );

      if (input.decision === "APPROVED") {
        const nextVersion = Number(reqRow.current_version ?? 1) + 1;
        let nextAmount = Number(reqRow.current_amount);
        let nextExpiry = String(reqRow.current_expiry).slice(0, 10);
        const confRef =
          input.issuerConfirmationReference?.trim() ||
          `LIF-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;

        if (reqRow.request_type === "Extension") {
          nextExpiry =
            reqRow.proposed_expiry_date
              ? String(reqRow.proposed_expiry_date).slice(0, 10)
              : reqRow.requested_value || nextExpiry;
          await client.query(
            `INSERT INTO guarantee_extension
               (reference, guarantee_id, lifecycle_request_id, old_expiry_date, new_expiry_date,
                reason, status, issuer_confirmation_ref, requested_by, approved_by, decided_at)
             VALUES ($1,$2,$3,$4,$5,$6,'APPROVED',$7,$8,$9,now())`,
            [
              `EXTV-${reqRow.reference}`,
              reqRow.guarantee_id,
              reqRow.id,
              reqRow.current_expiry,
              nextExpiry,
              reqRow.reason,
              confRef,
              reqRow.requested_by,
              user.sub,
            ],
          );
        } else if (reqRow.request_type === "Amendment") {
          nextAmount = reqRow.proposed_amount ? Number(reqRow.proposed_amount) : nextAmount;
          nextExpiry = reqRow.proposed_expiry_date
            ? String(reqRow.proposed_expiry_date).slice(0, 10)
            : nextExpiry;
          await client.query(
            `INSERT INTO guarantee_amendment
               (reference, guarantee_id, lifecycle_request_id, old_amount, new_amount,
                old_expiry_date, new_expiry_date, reason, status, issuer_confirmation_ref,
                requested_by, approved_by, decided_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'APPROVED',$9,$10,$11,now())`,
            [
              `AMDV-${reqRow.reference}`,
              reqRow.guarantee_id,
              reqRow.id,
              reqRow.current_amount,
              nextAmount,
              reqRow.current_expiry,
              nextExpiry,
              reqRow.reason,
              confRef,
              reqRow.requested_by,
              user.sub,
            ],
          );
        } else if (reqRow.request_type === "Release") {
          await this.executeDischarge(
            client,
            reqRow.guarantee_id,
            user,
            {
              dischargeType: "RELEASE",
              reason: input.reason,
              issuerConfirmationReference: confRef,
              collateralReleased: true,
            },
          );
        }

        if (reqRow.request_type === "Extension" || reqRow.request_type === "Amendment") {
          const snapshot = JSON.stringify({
            guaranteeId: reqRow.guarantee_id,
            version: nextVersion,
            amount: nextAmount,
            expiryDate: nextExpiry,
            requestType: reqRow.request_type,
            confRef,
          });
          const hash = createHash("sha256").update(snapshot).digest("hex");
          await client.query(
            `UPDATE guarantee
             SET amount = $2, expiry_date = $3, version = $4, document_hash = $5, updated_at = now()
             WHERE id = $1`,
            [reqRow.guarantee_id, nextAmount, nextExpiry, nextVersion, hash],
          );
          await client.query(
            `INSERT INTO guarantee_version
               (guarantee_id, version_no, change_type, amount, effective_date, expiry_date,
                terms_snapshot, document_hash, signed_by_user_id, reason)
             VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)`,
            [
              reqRow.guarantee_id,
              nextVersion,
              reqRow.request_type.toUpperCase(),
              nextAmount,
              reqRow.current_effective || reqRow.issue_date,
              nextExpiry,
              snapshot,
              hash,
              user.sub,
              input.reason.trim(),
            ],
          );
        }
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: `LIFECYCLE_${input.decision}`,
          entityType: "lifecycle_request",
          entityId: reqRow.id,
          detail: `${reqRow.reference} (${reqRow.g_ref}) -> ${input.decision}: ${input.reason}`,
          previousState: reqRow.status,
          resultingState: input.decision,
        },
        client,
      );

      await client.query("COMMIT");
      return { acknowledged: true, id: reqRow.id, status: input.decision };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async dischargeGuarantee(
    user: NgelpPrincipal,
    guaranteeIdOrRef: string,
    input: DischargeGuaranteeDto,
  ) {
    if (!APPROVER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized Issuer Approver or Signatory may discharge a guarantee.",
      });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const gRes = await client.query(
        `SELECT * FROM guarantee
         WHERE (id::text = $1 OR upper(reference) = upper($1))
           AND issuer_institution_id = $2
         FOR UPDATE`,
        [guaranteeIdOrRef, user.institutionId],
      );
      const g = gRes.rows[0];
      if (!g) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Guarantee not found in your issuing institution." });
      }
      const record = await this.executeDischarge(client, g.id, user, input);
      await client.query("COMMIT");
      return record;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private async executeDischarge(
    client: import("pg").PoolClient,
    guaranteeId: string,
    user: NgelpPrincipal,
    input: DischargeGuaranteeDto,
  ) {
    // SRS rule: An expired or active guarantee with an unresolved claim cannot be silently discharged
    const openClaims = await client.query<{ reference: string }>(
      `SELECT reference FROM claim
       WHERE guarantee_id = $1
         AND status IN ('SUBMITTED', 'UNDER_REVIEW', 'DOCUMENT_VERIFICATION', 'APPROVED', 'PARTIALLY_APPROVED', 'PAYMENT_PENDING')
       LIMIT 1`,
      [guaranteeId],
    );
    if (openClaims.rows[0]) {
      throw new ConflictException({
        code: "UNRESOLVED_CLAIM_EXISTS",
        detail: `Guarantee cannot be discharged while claim ${openClaims.rows[0].reference} remains unresolved.`,
      });
    }

    const ref = `DIS-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const { rows } = await client.query(
      `INSERT INTO discharge_record
         (reference, guarantee_id, institution_id, discharge_type, reason,
          issuer_confirmation_ref, collateral_released, discharged_by_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        ref,
        guaranteeId,
        user.institutionId,
        input.dischargeType,
        input.reason.trim(),
        input.issuerConfirmationReference.trim(),
        Boolean(input.collateralReleased),
        user.sub,
      ],
    );

    const nextStatus = input.dischargeType === "RELEASE" ? "RELEASED" : "DISCHARGED";
    await client.query(
      `UPDATE guarantee
       SET status = $2, discharge_status = 'DISCHARGED', discharged_at = now(), updated_at = now()
       WHERE id = $1`,
      [guaranteeId, nextStatus],
    );

    await this.audit.record(
      {
        actorEmail: user.email,
        actorUserId: user.sub,
        institutionId: user.institutionId,
        action: "GUARANTEE_DISCHARGED",
        entityType: "guarantee",
        entityId: guaranteeId,
        detail: `${ref} (${input.dischargeType}): ${input.reason}`,
        resultingState: nextStatus,
      },
      client,
    );

    return rows[0];
  }

  async listLifecycleRequests(user: NgelpPrincipal) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT lr.* FROM lifecycle_request lr
       JOIN guarantee g ON g.id = lr.guarantee_id
       WHERE $1::boolean
          OR g.applicant_institution_id = $2
          OR g.issuer_institution_id = $2
          OR g.beneficiary_institution_id = $2
          OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3))
       ORDER BY lr.created_at DESC
       LIMIT 200`,
      [isGlobal, user.institutionId, inst?.legal_name ?? null],
    );
    return { content: rows.map(mapLifecycleRequest), totalElements: rows.length };
  }

  async createClaim(user: NgelpPrincipal, input: CreateClaimDto) {
    if (!["BENEFICIARY_OFFICER", "BENEFICIARY"].includes(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized Beneficiary representative may submit a guarantee claim.",
      });
    }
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
         AND (beneficiary_institution_id = $2 OR ($3::text IS NOT NULL AND lower(beneficiary_name) = lower($3)))
       LIMIT 1`,
      [key, user.institutionId, inst?.legal_name ?? null],
    );
    const guarantee = guaranteeRes.rows[0];
    if (!guarantee) {
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "The referenced guarantee was not found within your beneficiary scope.",
      });
    }
    if (guarantee.discharge_status === "DISCHARGED" || guarantee.status === "RELEASED") {
      throw new ConflictException({
        code: "GUARANTEE_DISCHARGED",
        detail: "Claims cannot be lodged against a released or discharged guarantee.",
      });
    }
    if (input.amount > Number(guarantee.amount)) {
      throw new BadRequestException({
        code: "CLAIM_EXCEEDS_GUARANTEE",
        detail: "Claim amount cannot exceed the active guarantee amount.",
      });
    }

    const reference = `CLM-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const { rows } = await this.pool.query(
      `INSERT INTO claim
         (reference, guarantee_id, guarantee_reference, claimant_name, claimant_institution_id,
          amount, currency, partial, reason, status, submitted_by_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'SUBMITTED',$10)
       RETURNING *`,
      [
        reference,
        guarantee.id,
        guarantee.reference,
        inst?.legal_name || guarantee.beneficiary_name || user.email,
        user.institutionId,
        input.amount,
        input.currency?.toUpperCase() || guarantee.currency || "ETB",
        Boolean(input.partial),
        input.reason.trim(),
        user.sub,
      ],
    );

    await this.notifications.emitForInstitution(guarantee.issuer_institution_id, {
      category: "workflow",
      title: "New guarantee claim lodged",
      message: `${reference} lodged against ${guarantee.reference} for ${rows[0].currency} ${Number(input.amount).toLocaleString()}.`,
      href: `/bank/claims/${rows[0].id}`,
      entityType: "claim",
      entityId: rows[0].id,
    });

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "CLAIM_SUBMITTED",
      entityType: "claim",
      entityId: rows[0].id,
      detail: `${reference} against ${guarantee.reference} (${input.amount})`,
      resultingState: "SUBMITTED",
    });

    return mapClaim(rows[0], guarantee);
  }

  async updateClaimStatus(
    user: NgelpPrincipal,
    id: string,
    status: string,
    reason?: string,
    approvedAmount?: number,
  ) {
    if (!CHECKER_ROLES.has(user.role) && !APPROVER_ROLES.has(user.role) && !MAKER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "AUTHORITY_BOUNDARY_VIOLATION",
        detail: "Only authorized officers of the issuing institution may decide claims.",
      });
    }
    if (["APPROVED", "PARTIALLY_APPROVED", "SETTLED"].includes(status) && !APPROVER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Issuer Approver/Signatory role is required to approve or settle a claim.",
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const claimRes = await client.query(
        `SELECT c.*, g.issuer_institution_id, g.applicant_institution_id, g.beneficiary_institution_id,
                g.applicant_name, g.beneficiary_name, g.issuer_name
         FROM claim c
         JOIN guarantee g ON g.id = c.guarantee_id
         WHERE (c.id::text = $1 OR upper(c.reference) = upper($1))
           AND g.issuer_institution_id = $2
         FOR UPDATE`,
        [id, user.institutionId],
      );
      const claim = claimRes.rows[0];
      if (!claim) {
        throw new NotFoundException({
          code: "NOT_FOUND",
          detail: "Claim record not found within your issuing institution.",
        });
      }

      const resolvedApproved =
        status === "APPROVED"
          ? Number(claim.amount)
          : status === "PARTIALLY_APPROVED"
            ? approvedAmount ?? Number(claim.amount)
            : status === "REJECTED"
              ? 0
              : null;
      const resolvedRejected =
        resolvedApproved !== null ? Math.max(0, Number(claim.amount) - resolvedApproved) : null;

      const { rows } = await client.query(
        `UPDATE claim
         SET status = $2,
             approved_amount = COALESCE($3, approved_amount),
             rejected_amount = COALESCE($4, rejected_amount),
             decision_note = COALESCE($5, decision_note),
             decided_by_user_id = $6,
             decided_at = now(),
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [claim.id, status, resolvedApproved, resolvedRejected, reason?.trim() || null, user.sub],
      );

      if (["APPROVED", "PARTIALLY_APPROVED", "REJECTED"].includes(status)) {
        await client.query(
          `INSERT INTO claim_decision
             (claim_id, institution_id, decision, approved_amount, rejected_amount,
              reason, decision_reference, decided_by_user_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            claim.id,
            user.institutionId,
            status,
            resolvedApproved,
            resolvedRejected,
            reason?.trim() || `Claim ${status}`,
            `CLMDEC-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`,
            user.sub,
          ],
        );
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: `CLAIM_${status}`,
          entityType: "claim",
          entityId: claim.id,
          detail: `${claim.reference} -> ${status}${reason ? `: ${reason}` : ""}`,
          previousState: claim.status,
          resultingState: status,
        },
        client,
      );

      await this.notifications.emitForInstitution(
        claim.beneficiary_institution_id,
        {
          category: "workflow",
          title: `Claim ${status.toLowerCase().replaceAll("_", " ")}`,
          message: `Claim ${claim.reference} updated to ${status}.`,
          href: `/beneficiary/claims/${claim.id}`,
          entityType: "claim",
          entityId: claim.id,
        },
        client,
      );

      await client.query("COMMIT");
      return mapClaim(rows[0], claim);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async recordClaimSettlement(user: NgelpPrincipal, claimId: string, input: ClaimSettlementDto) {
    if (!APPROVER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized Issuer Approvers may record settlement references.",
      });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const claimRes = await client.query(
        `SELECT c.*, g.issuer_institution_id
         FROM claim c
         JOIN guarantee g ON g.id = c.guarantee_id
         WHERE (c.id::text = $1 OR upper(c.reference) = upper($1))
           AND g.issuer_institution_id = $2
         FOR UPDATE`,
        [claimId, user.institutionId],
      );
      const claim = claimRes.rows[0];
      if (!claim) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Claim not found in your institution." });
      }

      const ref = `SET-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
      const { rows } = await client.query(
        `INSERT INTO payment_settlement
           (reference, claim_id, guarantee_id, institution_id, payment_reference,
            payment_status, amount, currency, settlement_date, recorded_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING *`,
        [
          ref,
          claim.id,
          claim.guarantee_id,
          user.institutionId,
          input.paymentReference.trim(),
          input.paymentStatus,
          input.amount,
          claim.currency || "ETB",
          input.settlementDate || new Date().toISOString().slice(0, 10),
          user.sub,
        ],
      );

      if (input.paymentStatus === "SETTLED") {
        await client.query(
          "UPDATE claim SET status = 'SETTLED', updated_at = now() WHERE id = $1",
          [claim.id],
        );
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "CLAIM_SETTLEMENT_RECORDED",
          entityType: "payment_settlement",
          entityId: rows[0].id,
          detail: `${ref} (${input.paymentStatus}, ref:${input.paymentReference})`,
        },
        client,
      );
      await client.query("COMMIT");
      return rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listClaims(user: NgelpPrincipal, query: { status?: string; search?: string } = {}) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const conditions: string[] = [
      `($1::boolean
        OR g.applicant_institution_id = $2
        OR g.issuer_institution_id = $2
        OR g.beneficiary_institution_id = $2
        OR c.claimant_institution_id = $2
        OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3)))`,
    ];
    const values: unknown[] = [isGlobal, user.institutionId, inst?.legal_name ?? null];
    if (query.status) {
      values.push(query.status);
      conditions.push(`c.status = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(c.reference) LIKE $${values.length} OR lower(coalesce(c.guarantee_reference, '')) LIKE $${values.length})`,
      );
    }

    const { rows } = await this.pool.query(
      `SELECT c.*, g.applicant_name, g.beneficiary_name, g.issuer_name
       FROM claim c
       JOIN guarantee g ON g.id = c.guarantee_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY c.submitted_at DESC
       LIMIT 200`,
      values,
    );
    return { content: rows.map((row) => mapClaim(row, row)), totalElements: rows.length };
  }

  async getClaim(user: NgelpPrincipal, idOrRef: string) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT c.*, g.applicant_name, g.beneficiary_name, g.issuer_name
       FROM claim c
       JOIN guarantee g ON g.id = c.guarantee_id
       WHERE (c.id::text = $1 OR upper(c.reference) = upper($1))
         AND ($2::boolean
              OR g.applicant_institution_id = $3
              OR g.issuer_institution_id = $3
              OR g.beneficiary_institution_id = $3
              OR c.claimant_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(g.beneficiary_name) = lower($4)))
       LIMIT 1`,
      [idOrRef, isGlobal, user.institutionId, inst?.legal_name ?? null],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Claim not found." });
    }
    const [decisions, settlements] = await Promise.all([
      this.pool.query("SELECT * FROM claim_decision WHERE claim_id = $1 ORDER BY created_at DESC", [rows[0].id]),
      this.pool.query("SELECT * FROM payment_settlement WHERE claim_id = $1 ORDER BY created_at DESC", [rows[0].id]),
    ]);
    return {
      ...mapClaim(rows[0], rows[0]),
      decisions: decisions.rows,
      settlements: settlements.rows,
    };
  }

  async listDisputes(user: NgelpPrincipal) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT d.*, g.reference AS guarantee_reference, g.applicant_name, g.beneficiary_name, g.issuer_name,
              (SELECT count(*)::int FROM dispute_evidence e WHERE e.dispute_id = d.id) AS evidence_count
       FROM dispute d
       JOIN guarantee g ON g.id = d.guarantee_id
       WHERE $1::boolean
          OR g.applicant_institution_id = $2
          OR g.issuer_institution_id = $2
          OR g.beneficiary_institution_id = $2
          OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3))
       ORDER BY d.created_at DESC
       LIMIT 200`,
      [isGlobal, user.institutionId, inst?.legal_name ?? null],
    );
    return { content: rows.map(mapDispute), totalElements: rows.length };
  }

  async getDispute(user: NgelpPrincipal, idOrRef: string) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT d.*, g.reference AS guarantee_reference, g.applicant_name, g.beneficiary_name, g.issuer_name,
              (SELECT count(*)::int FROM dispute_evidence e WHERE e.dispute_id = d.id) AS evidence_count
       FROM dispute d
       JOIN guarantee g ON g.id = d.guarantee_id
       WHERE (d.id::text = $1 OR upper(d.case_number) = upper($1))
         AND ($2::boolean
              OR g.applicant_institution_id = $3
              OR g.issuer_institution_id = $3
              OR g.beneficiary_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(g.beneficiary_name) = lower($4)))
       LIMIT 1`,
      [idOrRef, isGlobal, user.institutionId, inst?.legal_name ?? null],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Dispute case not found." });
    }
    const [evidence, messages, decisions] = await Promise.all([
      this.pool.query(
        `SELECT e.*, u.full_name AS submitted_by_name
         FROM dispute_evidence e
         LEFT JOIN platform_user u ON u.id = e.submitted_by_user_id
         WHERE e.dispute_id = $1 ORDER BY e.created_at DESC`,
        [rows[0].id],
      ),
      this.pool.query(
        `SELECT m.*, u.full_name AS sender_name, u.email AS sender_email
         FROM dispute_message m
         LEFT JOIN platform_user u ON u.id = m.sender_user_id
         WHERE m.dispute_id = $1 ORDER BY m.created_at ASC`,
        [rows[0].id],
      ),
      this.pool.query(
        `SELECT dd.*, u.full_name AS decided_by_name
         FROM dispute_decision dd
         LEFT JOIN platform_user u ON u.id = dd.decided_by_user_id
         WHERE dd.dispute_id = $1 ORDER BY dd.created_at DESC`,
        [rows[0].id],
      ),
    ]);
    return {
      ...mapDispute(rows[0]),
      evidence: evidence.rows,
      messages: messages.rows,
      decisions: decisions.rows,
    };
  }

  async createDispute(user: NgelpPrincipal, input: CreateDisputeDto) {
    if (user.role === "REGULATOR") {
      throw new ForbiddenException({ code: "READ_ONLY_ROLE", detail: "Regulator accounts cannot open disputes." });
    }
    const guarantee = await this.getGuarantee(user, input.guaranteeId);
    const caseNumber = `DSP-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;

    const { rows } = await this.pool.query(
      `INSERT INTO dispute
         (case_number, guarantee_id, claim_id, institution_id, opened_by_user_id,
          dispute_type, subject, description, status, priority)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'OPEN',$9)
       RETURNING *`,
      [
        caseNumber,
        guarantee.id,
        input.claimId || null,
        user.institutionId,
        user.sub,
        input.disputeType.trim(),
        input.subject.trim(),
        input.description?.trim() || null,
        input.priority || "NORMAL",
      ],
    );

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "DISPUTE_OPENED",
      entityType: "dispute",
      entityId: rows[0].id,
      detail: `${caseNumber} on ${guarantee.reference}: ${input.subject}`,
      resultingState: "OPEN",
    });

    return mapDispute({
      ...rows[0],
      guarantee_reference: guarantee.reference,
      applicant_name: guarantee.applicantName,
      beneficiary_name: guarantee.beneficiaryName,
      issuer_name: guarantee.issuerName,
      evidence_count: 0,
    });
  }

  async addDisputeMessage(user: NgelpPrincipal, disputeId: string, input: DisputeMessageDto) {
    const dispute = await this.getDispute(user, disputeId);
    const { rows } = await this.pool.query(
      `INSERT INTO dispute_message (dispute_id, sender_user_id, message, confidentiality)
       VALUES ($1,$2,$3,$4)
       RETURNING *`,
      [dispute.id, user.sub, input.message.trim(), input.confidentiality || "PARTIES"],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "DISPUTE_MESSAGE_POSTED",
      entityType: "dispute",
      entityId: dispute.id,
      detail: `Case message posted on ${dispute.caseNumber}`,
    });
    return rows[0];
  }

  async addDisputeEvidence(user: NgelpPrincipal, disputeId: string, input: DisputeEvidenceDto) {
    const dispute = await this.getDispute(user, disputeId);
    const integrityHash = createHash("sha256")
      .update(`${dispute.id}|${input.title}|${input.description ?? ""}|${Date.now()}`)
      .digest("hex");
    const { rows } = await this.pool.query(
      `INSERT INTO dispute_evidence
         (dispute_id, document_id, submitted_by_user_id, category, title, description, integrity_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [
        dispute.id,
        input.documentId || null,
        user.sub,
        input.category.trim(),
        input.title.trim(),
        input.description?.trim() || null,
        integrityHash,
      ],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "DISPUTE_EVIDENCE_ADDED",
      entityType: "dispute",
      entityId: dispute.id,
      detail: `Evidence '${input.title}' added to ${dispute.caseNumber}`,
    });
    return rows[0];
  }

  async decideDispute(user: NgelpPrincipal, disputeId: string, input: DisputeDecisionDto) {
    if (!["PLATFORM_OPERATOR", "ISSUER_APPROVER", "INSTITUTION_ADMIN"].includes(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized dispute reviewers may record a dispute decision.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    const nextStatus = input.isAppeal
      ? "APPEALED"
      : input.isFinal
        ? "CLOSED"
        : "DECISION_ISSUED";

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        `INSERT INTO dispute_decision
           (dispute_id, decision, reason, outcome, is_appeal, supersedes_decision_id, decided_by_user_id, is_final)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING *`,
        [
          dispute.id,
          input.decision.trim(),
          input.reason.trim(),
          input.outcome?.trim() || null,
          Boolean(input.isAppeal),
          input.supersedesDecisionId || null,
          user.sub,
          Boolean(input.isFinal),
        ],
      );
      await client.query(
        `UPDATE dispute
         SET status = $2, resolution_summary = $3, updated_at = now()
         WHERE id = $1`,
        [dispute.id, nextStatus, input.reason.trim()],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: input.isAppeal ? "DISPUTE_APPEALED" : "DISPUTE_DECISION_RECORDED",
          entityType: "dispute",
          entityId: dispute.id,
          detail: `${dispute.caseNumber} -> ${nextStatus}: ${input.decision}`,
          previousState: dispute.status,
          resultingState: nextStatus,
        },
        client,
      );
      await client.query("COMMIT");
      return rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listAuditEvents(user: NgelpPrincipal, query: { action?: string; search?: string } = {}) {
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR" || user.role === "PLATFORM_AUDITOR";
    const conditions: string[] = [
      `($1::boolean OR institution_id = $2 OR lower(actor_email) = lower($3))`,
    ];
    const values: unknown[] = [isGlobal, user.institutionId, user.email];
    if (query.action) {
      values.push(query.action);
      conditions.push(`action = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(coalesce(actor_email, '')) LIKE $${values.length}
          OR lower(action) LIKE $${values.length}
          OR lower(coalesce(detail, '')) LIKE $${values.length})`,
      );
    }

    const { rows } = await this.pool.query(
      `SELECT id, sequence_no, actor_email, action, entity_type, entity_id, detail,
              correlation_id, previous_state, resulting_state, authorization_outcome,
              event_hash, created_at
       FROM audit_event
       WHERE ${conditions.join(" AND ")}
       ORDER BY sequence_no DESC
       LIMIT 200`,
      values,
    );
    return {
      content: rows.map((row) => ({
        id: row.id,
        sequenceNo: Number(row.sequence_no),
        actorEmail: row.actor_email,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        detail: row.detail,
        correlationId: row.correlation_id,
        previousState: row.previous_state,
        resultingState: row.resulting_state,
        authorizationOutcome: row.authorization_outcome,
        eventHash: row.event_hash,
        createdAt: row.created_at,
      })),
      totalElements: rows.length,
    };
  }

  async verifyPublic(reference: string, ip?: string) {
    const normalized = reference.trim().toUpperCase();
    const { rows } = await this.pool.query(
      `SELECT id, reference, verification_reference, issuer_name, guarantee_type,
              amount, currency, status, discharge_status, issue_date, expiry_date,
              version, signature_status, document_hash, public_visible_amount
       FROM guarantee
       WHERE upper(reference) = $1 OR upper(coalesce(verification_reference, '')) = $1
       LIMIT 1`,
      [normalized],
    );
    const row = rows[0];
    if (!row) {
      await this.pool.query(
        `INSERT INTO beneficiary_verification_log (reference_queried, outcome, verifier_ip)
         VALUES ($1, 'NOT_FOUND', $2)`,
        [normalized, ip ?? null],
      );
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "No matching guarantee record was found in the NGELP registry.",
      });
    }

    const signatureValid = row.signature_status === "SIGNED" && Boolean(row.document_hash || row.version >= 1);
    await this.pool.query(
      `INSERT INTO beneficiary_verification_log (guarantee_id, reference_queried, outcome, verifier_ip)
       VALUES ($1, $2, 'VERIFIED', $3)`,
      [row.id, normalized, ip ?? null],
    );

    return {
      reference: row.reference,
      verificationReference: row.verification_reference || row.reference,
      issuerName: row.issuer_name,
      guaranteeType: row.guarantee_type,
      amount: row.public_visible_amount ? Number(row.amount) : null,
      currency: row.currency,
      publicVisibleAmount: Boolean(row.public_visible_amount),
      status: row.status,
      dischargeStatus: row.discharge_status ?? "NOT_DISCHARGED",
      issueDate: row.issue_date,
      expiryDate: row.expiry_date,
      version: row.version ?? 1,
      signatureValid,
      verifiedAt: new Date().toISOString(),
    };
  }

  async dashboardSummary(user: NgelpPrincipal) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const appScope = isGlobal
      ? { clause: "TRUE", values: [] as unknown[] }
      : {
          clause:
            "(applicant_institution_id = $1 OR issuer_institution_id = $1 OR beneficiary_institution_id = $1)",
          values: [user.institutionId] as unknown[],
        };
    const guaranteeScope = isGlobal
      ? { clause: "TRUE", values: [] as unknown[] }
      : {
          clause:
            "(applicant_institution_id = $1 OR issuer_institution_id = $1 OR beneficiary_institution_id = $1 OR ($2::text IS NOT NULL AND lower(beneficiary_name) = lower($2)))",
          values: [user.institutionId, inst?.legal_name ?? null] as unknown[],
        };

    const [
      applications,
      guarantees,
      claims,
      disputes,
      monthlyTrend,
      byType,
      pendingInstitutions,
      activeInstitutions,
      verifications,
      fees,
    ] = await Promise.all([
      this.pool.query(
        `SELECT status, count(*)::int AS count FROM guarantee_application
         WHERE ${appScope.clause} GROUP BY status`,
        appScope.values,
      ),
      this.pool.query(
        `SELECT status, count(*)::int AS count, coalesce(sum(amount), 0)::numeric AS total_amount
         FROM guarantee
         WHERE ${guaranteeScope.clause} GROUP BY status`,
        guaranteeScope.values,
      ),
      this.pool.query(
        `SELECT c.status, count(*)::int AS count
         FROM claim c
         JOIN guarantee g ON g.id = c.guarantee_id
         WHERE ${guaranteeScope.clause.replace(/applicant_institution_id/g, "g.applicant_institution_id").replace(/issuer_institution_id/g, "g.issuer_institution_id").replace(/beneficiary_institution_id/g, "g.beneficiary_institution_id").replace(/beneficiary_name/g, "g.beneficiary_name")}
         GROUP BY c.status`,
        guaranteeScope.values,
      ),
      this.pool.query(
        `SELECT d.status, count(*)::int AS count
         FROM dispute d
         JOIN guarantee g ON g.id = d.guarantee_id
         WHERE ${guaranteeScope.clause.replace(/applicant_institution_id/g, "g.applicant_institution_id").replace(/issuer_institution_id/g, "g.issuer_institution_id").replace(/beneficiary_institution_id/g, "g.beneficiary_institution_id").replace(/beneficiary_name/g, "g.beneficiary_name")}
         GROUP BY d.status`,
        guaranteeScope.values,
      ),
      this.pool.query(
        `SELECT to_char(date_trunc('month', created_at), 'Mon') AS label,
                count(*)::int AS count,
                coalesce(sum(amount), 0)::numeric AS amount
         FROM guarantee
         WHERE ${guaranteeScope.clause}
         GROUP BY date_trunc('month', created_at), to_char(date_trunc('month', created_at), 'Mon')
         ORDER BY date_trunc('month', created_at) ASC
         LIMIT 8`,
        guaranteeScope.values,
      ),
      this.pool.query(
        `SELECT guarantee_type, count(*)::int AS count, coalesce(sum(amount), 0)::numeric AS total_amount
         FROM guarantee
         WHERE ${guaranteeScope.clause}
         GROUP BY guarantee_type
         ORDER BY count DESC`,
        guaranteeScope.values,
      ),
      this.pool.query(
        `SELECT count(*)::int AS count FROM institution WHERE status = 'PENDING_VERIFICATION'`,
      ),
      this.pool.query(
        `SELECT count(*)::int AS count FROM institution WHERE status = 'ACTIVE'`,
      ),
      this.pool.query(
        `SELECT count(*)::int AS count FROM beneficiary_verification_log WHERE outcome = 'VERIFIED'`,
      ),
      this.pool.query(
        `SELECT coalesce(sum(amount), 0)::numeric AS total_fees FROM platform_fee_record`,
      ),
    ]);

    return {
      applications: Object.fromEntries(applications.rows.map((r) => [r.status, r.count])),
      guarantees: Object.fromEntries(guarantees.rows.map((r) => [r.status, r.count])),
      claims: Object.fromEntries(claims.rows.map((r) => [r.status, r.count])),
      disputes: Object.fromEntries(disputes.rows.map((r) => [r.status, r.count])),
      totalActiveExposure: guarantees.rows
        .filter((row) => row.status === "ACTIVE" || row.status === "EXPIRING_SOON")
        .reduce((sum, row) => sum + Number(row.total_amount || 0), 0),
      totalGuarantees: guarantees.rows.reduce((sum, row) => sum + row.count, 0),
      monthlyTrend: monthlyTrend.rows.map((r) => ({
        label: r.label,
        count: r.count,
        amount: Number(r.amount),
      })),
      byType: byType.rows.map((r) => ({
        guaranteeType: r.guarantee_type,
        count: r.count,
        totalAmount: Number(r.total_amount),
      })),
      pendingInstitutions: pendingInstitutions.rows[0]?.count ?? 0,
      activeInstitutions: activeInstitutions.rows[0]?.count ?? 0,
      verifiedChecksCount: verifications.rows[0]?.count ?? 0,
      totalPlatformFees: Number(fees.rows[0]?.total_fees ?? 0),
    };
  }

  async exportGuaranteesCsv(user: NgelpPrincipal): Promise<string> {
    const { content } = await this.listGuarantees(user, { size: 200 });
    const header = [
      "Reference",
      "VerificationReference",
      "Applicant",
      "Beneficiary",
      "Issuer",
      "Type",
      "Amount",
      "Currency",
      "Status",
      "DischargeStatus",
      "IssueDate",
      "ExpiryDate",
    ].join(",");
    const lines = content.map((g) =>
      [
        g.reference,
        g.verificationReference,
        csvEscape(g.applicantName),
        csvEscape(g.beneficiaryName),
        csvEscape(g.issuerName),
        csvEscape(g.guaranteeType),
        g.amount,
        g.currency,
        g.status,
        g.dischargeStatus,
        g.issueDate,
        g.expiryDate,
      ].join(","),
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "GUARANTEE_REGISTRY_EXPORTED",
      entityType: "guarantee",
      detail: `Exported ${content.length} guarantees to CSV`,
    });
    return [header, ...lines].join("\n");
  }

  private async checkIdempotency(
    key: string,
    userId: string,
    method: string,
    path: string,
  ): Promise<unknown | null> {
    const { rows } = await this.pool.query<{ response_body: unknown }>(
      `SELECT response_body FROM idempotency_record
       WHERE idempotency_key = $1 AND actor_user_id = $2 AND method = $3 AND path = $4
         AND expires_at > now()
       LIMIT 1`,
      [key, userId, method, path],
    );
    return rows[0]?.response_body ?? null;
  }

  private async saveIdempotency(
    client: import("pg").PoolClient,
    key: string,
    userId: string,
    method: string,
    path: string,
    payload: unknown,
    status: number,
    responseBody: unknown,
  ) {
    const hash = createHash("sha256").update(JSON.stringify(payload ?? {})).digest("hex");
    await client.query(
      `INSERT INTO idempotency_record
         (idempotency_key, actor_user_id, method, path, request_hash, response_status, response_body)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
       ON CONFLICT (idempotency_key, actor_user_id, method, path) DO NOTHING`,
      [key, userId, method, path, hash, status, JSON.stringify(responseBody)],
    );
  }

  private async institutionFor(id: string | null) {
    if (!id) return null;
    const { rows } = await this.pool.query(
      "SELECT id, legal_name, institution_type FROM institution WHERE id = $1 LIMIT 1",
      [id],
    );
    return rows[0] ?? null;
  }

  private async institutionByName(name: string) {
    const { rows } = await this.pool.query(
      "SELECT id, legal_name FROM institution WHERE lower(legal_name) = lower($1) LIMIT 1",
      [name.trim()],
    );
    return rows[0] ?? null;
  }

  private async issuerFor(code: string | undefined, name: string) {
    const { rows } = await this.pool.query(
      `SELECT id, legal_name FROM institution
       WHERE institution_type = 'ISSUER' AND status = 'ACTIVE'
         AND (($1::text IS NOT NULL AND code = upper($1))
              OR lower(legal_name) = lower($2)
              OR lower(coalesce(trading_name, '')) = lower($2))
       LIMIT 1`,
      [code ?? null, name.trim()],
    );
    return rows[0] ?? null;
  }

  private async resolveProduct(code: string | undefined, guaranteeType: string) {
    const { rows } = await this.pool.query(
      `SELECT id, code, name FROM guarantee_product
       WHERE ($1::text IS NOT NULL AND code = upper($1))
          OR lower(name) = lower($2)
       LIMIT 1`,
      [code ?? null, guaranteeType.trim()],
    );
    return rows[0] ?? null;
  }
}

function csvEscape(val: unknown): string {
  const s = String(val ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapApplication(row: any) {
  return {
    id: row.id,
    reference: row.reference,
    productId: row.product_id,
    productCode: row.product_code,
    applicantName: row.applicant_name,
    applicantInstitutionId: row.applicant_institution_id,
    beneficiaryName: row.beneficiary_name,
    beneficiaryInstitutionId: row.beneficiary_institution_id,
    issuerName: row.issuer_name,
    issuerInstitutionId: row.issuer_institution_id,
    guaranteeType: row.guarantee_type,
    amount: Number(row.amount),
    currency: row.currency,
    contractReference: row.contract_reference,
    contractTitle: row.contract_title,
    tenderReference: row.tender_reference,
    procurementReference: row.procurement_reference,
    tenderValue: row.tender_value === null ? null : Number(row.tender_value),
    effectiveDate: row.effective_date,
    expiryDate: row.expiry_date,
    purpose: row.purpose,
    branch: row.branch,
    decisionNote: row.decision_note,
    collateralStatus: row.collateral_status ?? "PENDING",
    collateralAmount: row.collateral_amount === null ? null : Number(row.collateral_amount),
    riskLevel: row.risk_level ?? "LOW",
    makerUserId: row.maker_user_id,
    checkerUserId: row.checker_user_id,
    approverUserId: row.approver_user_id,
    status: row.status,
    submittedAt: row.submitted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapGuarantee(row: any) {
  return {
    id: row.id,
    reference: row.reference,
    verificationReference: row.verification_reference || row.reference,
    applicationId: row.application_id,
    issuerGuaranteeNumber: row.issuer_guarantee_number || row.reference,
    issuerConfirmationRef: row.issuer_confirmation_ref,
    applicantName: row.applicant_name,
    applicantInstitutionId: row.applicant_institution_id,
    beneficiaryName: row.beneficiary_name,
    beneficiaryInstitutionId: row.beneficiary_institution_id,
    issuerName: row.issuer_name,
    issuerInstitutionId: row.issuer_institution_id,
    guaranteeType: row.guarantee_type,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    dischargeStatus: row.discharge_status ?? "NOT_DISCHARGED",
    dischargedAt: row.discharged_at ?? null,
    issueDate: row.issue_date,
    effectiveDate: row.effective_date ?? row.issue_date,
    expiryDate: row.expiry_date,
    branch: row.branch || "Head Office",
    contractReference: row.contract_reference,
    contractTitle: row.contract_title,
    version: row.version ?? 1,
    signatureStatus: row.signature_status ?? "SIGNED",
    documentHash: row.document_hash ?? null,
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
    partial: Boolean(row.partial),
    reason: row.reason,
    status: row.status,
    approvedAmount: row.approved_amount === null || row.approved_amount === undefined ? null : Number(row.approved_amount),
    rejectedAmount: row.rejected_amount === null || row.rejected_amount === undefined ? null : Number(row.rejected_amount),
    decisionNote: row.decision_note ?? null,
    submittedAt: row.submitted_at,
    decidedAt: row.decided_at ?? null,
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
    proposedAmount: row.proposed_amount === null || row.proposed_amount === undefined ? null : Number(row.proposed_amount),
    proposedExpiryDate: row.proposed_expiry_date ?? null,
    reason: row.reason,
    status: row.status,
    decisionNote: row.decision_note ?? null,
    decidedAt: row.decided_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDispute(row: any) {
  return {
    id: row.id,
    caseNumber: row.case_number,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference,
    claimId: row.claim_id,
    applicantName: row.applicant_name,
    beneficiaryName: row.beneficiary_name,
    issuerName: row.issuer_name,
    disputeType: row.dispute_type,
    subject: row.subject,
    description: row.description,
    status: row.status,
    priority: row.priority,
    evidenceCount: Number(row.evidence_count ?? 0),
    resolutionSummary: row.resolution_summary ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
