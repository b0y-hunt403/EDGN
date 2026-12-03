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
import { resolveIssuanceFee } from "../billing/tariff";
import { LegalHoldService } from "../legal/legal-hold.service";
import {
  assertDisputeTransition,
  assertCourtReferralAllowed,
} from "../legal/legal-state";
import {
  ClaimSettlementDto,
  CollateralDto,
  CreateApplicationDto,
  CreateClaimDto,
  CreateDisputeDto,
  CreateLifecycleRequestDto,
  DischargeGuaranteeDto,
  DisputeAssignmentDto,
  DisputeClosureDto,
  DisputeCourtReferralDto,
  DisputeDecisionDto,
  DisputeEscalationDto,
  DisputeEvidenceDto,
  DisputeInternalNoteDto,
  DisputeMessageDto,
  DisputeResponseDto,
  DisputeTransitionDto,
  IssueGuaranteeDto,
  LifecycleDecisionDto,
} from "./workspace.dto";

import {
  APPLICATION_STATES,
  assertClaimTransitionAllowed,
  assertDisputeDecisionAllowed,
  assertLifecycleDecisionAllowed,
  assertLifecycleRequestValid,
  assertSeparationOfDuties,
  assertTransitionAllowed,
  normalizeApplicationStatus,
  toIsoDateOnly,
} from "./workflow-state-machine";
import { mapAppRow } from "./workflow.service";

const MAKER_ROLES = new Set(["ISSUER_MAKER", "INSTITUTION_ADMIN"]);
const CHECKER_ROLES = new Set(["ISSUER_CHECKER"]);
const APPROVER_ROLES = new Set(["ISSUER_APPROVER", "ISSUER_SIGNATORY"]);

@Injectable()
export class WorkspaceService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly legalHolds: LegalHoldService,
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
      `SELECT ga.*, u.full_name AS assigned_to_name
       FROM guarantee_application ga
       LEFT JOIN platform_user u ON u.id = ga.assigned_to_user_id
       WHERE ${where}
       ORDER BY coalesce(ga.submitted_at, ga.created_at) DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset],
    );

    return {
      content: rows.map(mapAppRow),
      totalElements: countRes.rows[0]?.count ?? rows.length,
      page: query.page ?? 0,
      size: limit,
    };
  }

  async getApplication(user: NgelpPrincipal, id: string) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT ga.*, u.full_name AS assigned_to_name
       FROM guarantee_application ga
       LEFT JOIN platform_user u ON u.id = ga.assigned_to_user_id
       WHERE (ga.id::text = $1 OR upper(ga.reference) = upper($1))
         AND ($2::boolean
              OR ga.applicant_institution_id = $3
              OR ga.issuer_institution_id = $3
              OR ga.beneficiary_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(ga.beneficiary_name) = lower($4)))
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
    const hideInternal =
      user.role === "APPLICANT" ||
      user.role === "BENEFICIARY_OFFICER" ||
      user.role === "BENEFICIARY";

    const [reviews, decisions, collateral, docs, events, guaranteeRes, confirmationsRes] =
      await Promise.all([
        this.pool.query(
          `SELECT r.*, u.full_name AS reviewer_name, u.email AS reviewer_email
           FROM application_review r
           LEFT JOIN platform_user u ON u.id = r.reviewer_user_id
           WHERE r.application_id = $1
             AND ($2::boolean = FALSE OR coalesce(r.internal_only, FALSE) = FALSE)
           ORDER BY r.created_at DESC`,
          [app.id, hideInternal],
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
        this.pool.query(
          `SELECT id, application_id, actor_name, actor_role, event_type, from_status, to_status,
                  summary, internal_only, correlation_id, created_at
           FROM application_event
           WHERE application_id = $1
             AND ($2::boolean = FALSE OR internal_only = FALSE)
           ORDER BY created_at ASC`,
          [app.id, hideInternal],
        ),
        this.pool.query(
          `SELECT * FROM guarantee WHERE application_id = $1 AND registry_status <> 'QUARANTINED' LIMIT 1`,
          [app.id],
        ),
        !hideInternal
          ? this.pool.query(
              `SELECT * FROM issuance_confirmation WHERE application_id = $1 ORDER BY received_at DESC`,
              [app.id],
            )
          : Promise.resolve({ rows: [] }),
      ]);

    return {
      ...mapAppRow(app),
      reviews: reviews.rows,
      decisions: decisions.rows,
      collateral: collateral.rows,
      documents: docs.rows,
      events: events.rows,
      guarantee: guaranteeRes.rows[0] ? mapGuarantee(guaranteeRes.rows[0]) : null,
      issuanceConfirmations: confirmationsRes.rows,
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

      const canonicalCurrent = normalizeApplicationStatus(current.status);
      const canonicalTarget = normalizeApplicationStatus(targetStatus);
      assertTransitionAllowed(canonicalCurrent, canonicalTarget, reason);

      let stage = "APPLICANT";
      let setMaker = false;
      let setChecker = false;
      let setApprover = false;

      if (canonicalTarget === APPLICATION_STATES.SUBMITTED || canonicalTarget === APPLICATION_STATES.WITHDRAWN) {
        if (user.role !== "APPLICANT" || current.applicant_institution_id !== user.institutionId) {
          throw new ForbiddenException({
            code: "FORBIDDEN",
            detail: "Only the owning applicant organization can submit or withdraw this application.",
          });
        }
      } else if (
        canonicalCurrent === APPLICATION_STATES.RETURNED_TO_APPLICANT &&
        canonicalTarget === APPLICATION_STATES.PENDING_MAKER &&
        user.role === "APPLICANT"
      ) {
        if (current.applicant_institution_id !== user.institutionId) {
          throw new ForbiddenException({ code: "FORBIDDEN", detail: "Cross-tenant access denied." });
        }
        stage = "APPLICANT_RESPONSE";
      } else {
        if (current.issuer_institution_id !== user.institutionId) {
          throw new ForbiddenException({
            code: "CROSS_TENANT_DENIED",
            detail: "Only the designated issuing institution can review or decide this application.",
          });
        }

        if (
          canonicalTarget === APPLICATION_STATES.MAKER_IN_REVIEW ||
          canonicalTarget === APPLICATION_STATES.RETURNED_TO_APPLICANT ||
          canonicalTarget === APPLICATION_STATES.PENDING_CHECKER
        ) {
          if (!MAKER_ROLES.has(user.role)) {
            throw new ForbiddenException({ code: "FORBIDDEN", detail: "Issuer Maker role required." });
          }
          stage = "MAKER";
          setMaker = true;
        } else if (
          canonicalTarget === APPLICATION_STATES.CHECKER_IN_REVIEW ||
          canonicalTarget === APPLICATION_STATES.RETURNED_TO_MAKER ||
          canonicalTarget === APPLICATION_STATES.PENDING_APPROVER
        ) {
          if (
            canonicalTarget === APPLICATION_STATES.RETURNED_TO_MAKER &&
            APPROVER_ROLES.has(user.role) &&
            (canonicalCurrent === APPLICATION_STATES.PENDING_APPROVER ||
              canonicalCurrent === APPLICATION_STATES.APPROVER_IN_REVIEW)
          ) {
            assertSeparationOfDuties({
              stage: "APPROVER",
              actorUserId: user.sub,
              makerUserId: current.maker_user_id,
              checkerUserId: current.checker_user_id,
            });
            stage = "APPROVER";
            setApprover = true;
          } else {
            if (!CHECKER_ROLES.has(user.role)) {
              throw new ForbiddenException({ code: "FORBIDDEN", detail: "Issuer Checker role required." });
            }
            assertSeparationOfDuties({
              stage: "CHECKER",
              actorUserId: user.sub,
              makerUserId: current.maker_user_id,
              checkerUserId: current.checker_user_id,
            });
            stage = "CHECKER";
            setChecker = true;
          }
        } else if (
          canonicalTarget === APPLICATION_STATES.APPROVER_IN_REVIEW ||
          canonicalTarget === APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION ||
          canonicalTarget === APPLICATION_STATES.ISSUER_APPROVED ||
          canonicalTarget === APPLICATION_STATES.ISSUER_REJECTED
        ) {
          if (!APPROVER_ROLES.has(user.role)) {
            throw new ForbiddenException({
              code: "AUTHORITY_BOUNDARY_VIOLATION",
              detail: "Authorized Issuer Approver role is required to record an approval or rejection decision.",
            });
          }
          assertSeparationOfDuties({
            stage: "APPROVER",
            actorUserId: user.sub,
            makerUserId: current.maker_user_id,
            checkerUserId: current.checker_user_id,
          });
          stage = "APPROVER";
          setApprover = true;
        } else {
          throw new ConflictException({
            code: "INVALID_STATE_TRANSITION",
            detail: `Use dedicated issuance confirmation endpoints to transition to ${canonicalTarget}.`,
          });
        }
      }

      const storedTarget =
        canonicalTarget === APPLICATION_STATES.ISSUER_APPROVED
          ? APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION
          : canonicalTarget;

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET status = $2,
             decision_note = COALESCE($3, decision_note),
             maker_user_id = CASE WHEN $4::boolean THEN $5 ELSE maker_user_id END,
             checker_user_id = CASE WHEN $6::boolean THEN $5 ELSE checker_user_id END,
             approver_user_id = CASE WHEN $7::boolean THEN $5 ELSE approver_user_id END,
             issuer_decision_status = CASE
               WHEN $2 = 'PENDING_ISSUANCE_CONFIRMATION' THEN 'APPROVED'
               WHEN $2 = 'ISSUER_REJECTED' THEN 'REJECTED'
               ELSE issuer_decision_status
             END,
             issuance_confirmation_status = CASE
               WHEN $2 = 'PENDING_ISSUANCE_CONFIRMATION' THEN 'PENDING_CONFIRMATION'
               ELSE issuance_confirmation_status
             END,
             version = version + 1,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
          current.id,
          storedTarget,
          reason?.trim() || null,
          setMaker,
          user.sub,
          setChecker,
          setApprover,
        ],
      );

      await client.query(
        `INSERT INTO application_review
           (application_id, institution_id, stage, reviewer_user_id, decision, comments, internal_only, correlation_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          current.id,
          user.institutionId ?? current.issuer_institution_id,
          stage,
          user.sub,
          storedTarget,
          reason?.trim() || null,
          stage !== "APPLICANT" && storedTarget !== APPLICATION_STATES.RETURNED_TO_APPLICANT,
          correlationId ?? null,
        ],
      );

      if (
        storedTarget === APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION ||
        storedTarget === APPLICATION_STATES.ISSUER_REJECTED
      ) {
        const decValue =
          storedTarget === APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION ? "APPROVED" : "REJECTED";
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
            decValue,
            user.sub,
            decisionRef,
            decValue === "APPROVED" ? current.amount : 0,
            current.currency || "ETB",
            reason?.trim() || `Decision recorded by ${user.role}`,
          ],
        );
      }

      await client.query(
        `INSERT INTO application_event
           (application_id, actor_user_id, actor_name, actor_role, actor_institution_id,
            event_type, from_status, to_status, summary, internal_only, correlation_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          current.id,
          user.sub,
          user.email,
          user.role,
          user.institutionId,
          `APPLICATION_${storedTarget}`,
          canonicalCurrent,
          storedTarget,
          reason?.trim() || `${current.reference} transitioned to ${storedTarget}`,
          storedTarget === APPLICATION_STATES.RETURNED_TO_MAKER ||
            storedTarget === APPLICATION_STATES.CHECKER_IN_REVIEW,
          correlationId ?? null,
        ],
      );

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: `APPLICATION_${storedTarget}`,
          entityType: "guarantee_application",
          entityId: current.id,
          detail: `${current.reference}: ${canonicalCurrent} -> ${storedTarget}${reason ? ` (${reason})` : ""}`,
          correlationId,
          previousState: canonicalCurrent,
          resultingState: storedTarget,
        },
        client,
      );

      if (
        storedTarget === APPLICATION_STATES.RETURNED_TO_APPLICANT ||
        storedTarget === APPLICATION_STATES.ISSUER_REJECTED ||
        storedTarget === APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION
      ) {
        await this.notifications.emitForInstitution(
          current.applicant_institution_id,
          {
            category: "workflow",
            title: `Application ${storedTarget.toLowerCase().replaceAll("_", " ")}`,
            message: `${current.reference} updated to ${storedTarget}${reason ? `: ${reason}` : "."}`,
            href: `/applicant/applications/${current.id}`,
            entityType: "guarantee_application",
            entityId: current.id,
          },
          client,
        );
      }

      await client.query("COMMIT");
      return mapAppRow(rows[0]);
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

      const exchangeFee = await resolveIssuanceFee(
        client,
        Number(app.amount),
        app.currency || "ETB",
        issueDate,
      );
      await client.query(
        `INSERT INTO platform_fee_record
           (reference, institution_id, guarantee_id, fee_type, amount, currency,
            billing_status, period_month, tariff_id, tariff_code, tariff_version,
            fee_source, calculation_note)
         VALUES ($1,$2,$3,'ISSUANCE_EXCHANGE_FEE',$4,$5,'PENDING',$6,$7,$8,$9,$10,$11)`,
        [
          `FEE-${year}-${seq}`,
          app.issuer_institution_id,
          guaranteeRow.id,
          exchangeFee.amount,
          exchangeFee.currency,
          issueDate.slice(0, 7),
          exchangeFee.tariffId,
          exchangeFee.tariffCode,
          exchangeFee.tariffVersion,
          exchangeFee.source,
          exchangeFee.note,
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
    query: {
      status?: string;
      guaranteeType?: string;
      productCode?: string;
      from?: string;
      to?: string;
      sortBy?: string;
      sortDir?: string;
      search?: string;
      page?: number;
      size?: number;
    } = {},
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
    if (query.productCode?.trim()) {
      values.push(query.productCode.trim().toUpperCase());
      conditions.push(
        `(gp.code = $${values.length}
          OR ga.product_code = $${values.length}
          OR (g.product_id IS NULL AND upper(regexp_replace(g.guarantee_type, '[^a-zA-Z0-9]+', '_', 'g')) = $${values.length}))`,
      );
    }
    if (query.from) {
      values.push(query.from);
      conditions.push(`g.issue_date >= $${values.length}::date`);
    }
    if (query.to) {
      values.push(query.to);
      conditions.push(`g.issue_date <= $${values.length}::date`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(g.reference) LIKE $${values.length}
          OR lower(coalesce(g.verification_reference, '')) LIKE $${values.length}
          OR lower(g.applicant_name) LIKE $${values.length}
          OR lower(g.beneficiary_name) LIKE $${values.length}
          OR lower(coalesce(g.contract_reference, '')) LIKE $${values.length}
          OR lower(coalesce(ga.tender_reference, '')) LIKE $${values.length})`,
      );
    }

    const where = conditions.join(" AND ");
    const limit = Math.min(Math.max(query.size ?? 50, 1), 200);
    const offset = Math.max(query.page ?? 0, 0) * limit;
    const SORT_COLUMNS: Record<string, string> = {
      created_at: "g.created_at",
      issue_date: "g.issue_date",
      expiry_date: "g.expiry_date",
      amount: "g.amount",
      reference: "g.reference",
      status: "g.status",
    };
    const sortCol = SORT_COLUMNS[query.sortBy ?? ""] ?? "g.created_at";
    const sortDir = query.sortDir?.toUpperCase() === "ASC" ? "ASC" : "DESC";

    const countRes = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM guarantee g
       LEFT JOIN guarantee_product gp ON gp.id = g.product_id
       LEFT JOIN guarantee_application ga ON ga.id = g.application_id
       WHERE ${where}`,
      values,
    );

    const { rows } = await this.pool.query(
      `SELECT g.*, gp.code AS product_code, gp.name AS product_name,
              ga.tender_reference, ga.procurement_reference, ga.purpose AS application_purpose
       FROM guarantee g
       LEFT JOIN guarantee_product gp ON gp.id = g.product_id
       LEFT JOIN guarantee_application ga ON ga.id = g.application_id
       WHERE ${where}
       ORDER BY ${sortCol} ${sortDir}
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
    const [versions, lifecycleRequests, claims, disputes, docs, discharge, registryEvents] = await Promise.all([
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
      this.pool.query(
        "SELECT * FROM registry_event WHERE guarantee_id = $1 ORDER BY created_at ASC",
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
      registryEvents: registryEvents.rows,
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
    assertLifecycleRequestValid({
      requestType: input.requestType,
      guaranteeStatus: guarantee.status,
      dischargeStatus: guarantee.dischargeStatus,
      currentExpiryDate: guarantee.expiryDate,
      effectiveDate: guarantee.effectiveDate,
      proposedExpiryDate: input.proposedExpiryDate,
      requestedValue: input.requestedValue,
      proposedAmount: input.proposedAmount,
    });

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
      assertLifecycleDecisionAllowed({
        currentStatus: reqRow.status,
        requestType: reqRow.request_type,
        decision: input.decision,
        currentExpiryDate: reqRow.current_expiry,
        proposedExpiryDate: reqRow.proposed_expiry_date,
        requestedValue: reqRow.requested_value,
        proposedAmount: reqRow.proposed_amount,
      });

      await client.query(
        `UPDATE lifecycle_request
         SET status = $2, approved_by = $3, decision_note = $4, decided_at = now(), updated_at = now()
         WHERE id = $1`,
        [reqRow.id, input.decision, user.sub, input.reason.trim()],
      );

      if (input.decision === "APPROVED") {
        const nextVersion = Number(reqRow.current_version ?? 1) + 1;
        let nextAmount = Number(reqRow.current_amount);
        let nextExpiry = toIsoDateOnly(reqRow.current_expiry);
        const confRef =
          input.issuerConfirmationReference?.trim() ||
          `LIF-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;

        if (reqRow.request_type === "Extension") {
          nextExpiry =
            reqRow.proposed_expiry_date
              ? toIsoDateOnly(reqRow.proposed_expiry_date)
              : toIsoDateOnly(reqRow.requested_value) || nextExpiry;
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
            ? toIsoDateOnly(reqRow.proposed_expiry_date)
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
             SET amount = $2, expiry_date = $3, version = $4, document_hash = $5,
                 lifecycle_status = $6, updated_at = now()
             WHERE id = $1`,
            [
              reqRow.guarantee_id,
              nextAmount,
              nextExpiry,
              nextVersion,
              hash,
              reqRow.request_type === "Extension" ? "EXTENDED" : "AMENDED",
            ],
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
          await client.query(
            `INSERT INTO guarantee_supersession
               (guarantee_id, superseded_version_no, superseding_version_no, reason, created_by_user_id)
             VALUES ($1,$2,$3,$4,$5)`,
            [
              reqRow.guarantee_id,
              Number(reqRow.current_version ?? 1),
              nextVersion,
              input.reason.trim(),
              user.sub,
            ],
          );
          await client.query(
            `INSERT INTO registry_event
               (guarantee_id, actor_user_id, actor_name, actor_role, event_type,
                from_registry_status, to_registry_status, summary, metadata)
             VALUES ($1,$2,$3,$4,$5,'REGISTERED','REGISTERED',$6,$7::jsonb)`,
            [
              reqRow.guarantee_id,
              user.sub,
              user.email,
              user.role,
              `GUARANTEE_${reqRow.request_type.toUpperCase()}_REGISTERED`,
              `${reqRow.request_type} v${nextVersion} registered (${confRef}): ${input.reason.trim()}`,
              JSON.stringify({ version: nextVersion, amount: nextAmount, expiryDate: nextExpiry, confRef }),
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
    const gState = await client.query<{ status: string; discharge_status: string | null }>(
      "SELECT status, discharge_status FROM guarantee WHERE id = $1 FOR UPDATE",
      [guaranteeId],
    );
    const currentG = gState.rows[0];
    if (
      currentG &&
      (currentG.discharge_status === "DISCHARGED" ||
        currentG.status === "RELEASED" ||
        currentG.status === "DISCHARGED")
    ) {
      throw new ConflictException({
        code: "ALREADY_DISCHARGED",
        detail: "This guarantee has already been released or discharged.",
      });
    }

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

    await this.legalHolds.assertNoActiveHold(client, guaranteeId);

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
       SET status = $2, lifecycle_status = $2, discharge_status = 'DISCHARGED', discharged_at = now(), updated_at = now()
       WHERE id = $1`,
      [guaranteeId, nextStatus],
    );

    await client.query(
      `INSERT INTO registry_event
         (guarantee_id, actor_user_id, actor_name, actor_role, event_type,
          from_registry_status, to_registry_status, summary, metadata)
       VALUES ($1,$2,$3,$4,$5,'REGISTERED','REGISTERED',$6,$7::jsonb)`,
      [
        guaranteeId,
        user.sub,
        user.email,
        user.role,
        `GUARANTEE_${nextStatus}`,
        `${ref} (${input.dischargeType}): ${input.reason.trim()}`,
        JSON.stringify({ dischargeRef: ref, issuerConfirmationReference: input.issuerConfirmationReference }),
      ],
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
    if (
      guarantee.discharge_status === "DISCHARGED" ||
      guarantee.status === "RELEASED" ||
      guarantee.status === "DISCHARGED"
    ) {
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
    const committedRes = await this.pool.query<{ committed: string }>(
      `SELECT COALESCE(SUM(
         CASE
           WHEN status IN ('APPROVED', 'PARTIALLY_APPROVED', 'PAYMENT_PENDING', 'SETTLED')
             THEN COALESCE(approved_amount, amount)
           WHEN status IN ('SUBMITTED', 'UNDER_REVIEW', 'DOCUMENT_VERIFICATION')
             THEN amount
           ELSE 0
         END
       ), 0)::numeric AS committed
       FROM claim
       WHERE guarantee_id = $1`,
      [guarantee.id],
    );
    const committedAmount = Number(committedRes.rows[0]?.committed ?? 0);
    if (committedAmount + input.amount > Number(guarantee.amount)) {
      throw new BadRequestException({
        code: "CLAIM_EXCEEDS_GUARANTEE",
        detail: `Cumulative claims (${committedAmount + input.amount}) cannot exceed guarantee amount (${Number(guarantee.amount)}).`,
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
      if (claim.submitted_by_user_id && claim.submitted_by_user_id === user.sub) {
        throw new ForbiddenException({
          code: "SEPARATION_OF_DUTIES_VIOLATION",
          detail: "Submitter cannot adjudicate their own claim.",
        });
      }
      assertClaimTransitionAllowed({
        currentStatus: claim.status,
        targetStatus: status,
        claimAmount: Number(claim.amount),
        approvedAmount,
        reason,
      });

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
      if (!["APPROVED", "PARTIALLY_APPROVED", "PAYMENT_PENDING"].includes(claim.status)) {
        throw new ConflictException({
          code: "INVALID_STATE_TRANSITION",
          detail: `Cannot record settlement for claim in status ${claim.status}.`,
        });
      }
      await this.legalHolds.assertNoActiveHold(client, claim.guarantee_id);
      const payableLimit = Number(claim.approved_amount ?? claim.amount);
      if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > payableLimit) {
        throw new BadRequestException({
          code: "INVALID_SETTLEMENT_AMOUNT",
          detail: `Settlement amount must be greater than 0 and not exceed ${payableLimit}.`,
        });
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

  async listClaims(
    user: NgelpPrincipal,
    query: {
      status?: string;
      productCode?: string;
      from?: string;
      to?: string;
      search?: string;
      sortBy?: string;
      sortDir?: string;
      page?: number;
      size?: number;
    } = {},
  ) {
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
    if (query.status?.trim()) {
      values.push(query.status.trim().toUpperCase());
      conditions.push(`c.status = $${values.length}`);
    }
    if (query.productCode?.trim()) {
      values.push(query.productCode.trim().toUpperCase());
      conditions.push(
        `(gp.code = $${values.length}
          OR (g.product_id IS NULL AND upper(regexp_replace(g.guarantee_type, '[^a-zA-Z0-9]+', '_', 'g')) = $${values.length}))`,
      );
    }
    if (query.from) {
      values.push(query.from);
      conditions.push(`c.submitted_at >= $${values.length}::date`);
    }
    if (query.to) {
      values.push(query.to);
      conditions.push(`c.submitted_at < ($${values.length}::date + interval '1 day')`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(c.reference) LIKE $${values.length}
          OR lower(coalesce(c.guarantee_reference, '')) LIKE $${values.length}
          OR lower(coalesce(g.applicant_name, '')) LIKE $${values.length}
          OR lower(coalesce(g.beneficiary_name, '')) LIKE $${values.length}
          OR lower(coalesce(g.issuer_name, '')) LIKE $${values.length})`,
      );
    }

    const where = conditions.join(" AND ");
    const limit = Math.min(Math.max(query.size ?? 50, 1), 200);
    const offset = Math.max(query.page ?? 0, 0) * limit;
    const SORT_COLUMNS: Record<string, string> = {
      submitted_at: "c.submitted_at",
      amount: "c.amount",
      status: "c.status",
      reference: "c.reference",
    };
    const sortCol = SORT_COLUMNS[query.sortBy ?? ""] ?? "c.submitted_at";
    const sortDir = query.sortDir?.toUpperCase() === "ASC" ? "ASC" : "DESC";

    const countRes = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM claim c
       JOIN guarantee g ON g.id = c.guarantee_id
       LEFT JOIN guarantee_product gp ON gp.id = g.product_id
       WHERE ${where}`,
      values,
    );

    const { rows } = await this.pool.query(
      `SELECT c.*, g.applicant_name, g.beneficiary_name, g.issuer_name,
              gp.code AS product_code, gp.name AS product_name
       FROM claim c
       JOIN guarantee g ON g.id = c.guarantee_id
       LEFT JOIN guarantee_product gp ON gp.id = g.product_id
       WHERE ${where}
       ORDER BY ${sortCol} ${sortDir}
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset],
    );
    return {
      content: rows.map((row) => mapClaim(row, row)),
      totalElements: countRes.rows[0]?.count ?? rows.length,
      page: query.page ?? 0,
      size: limit,
    };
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
              au.full_name AS assigned_to_name,
              jc.reference AS judicial_case_reference,
              lh.reference AS legal_hold_reference,
              (SELECT count(*)::int FROM dispute_evidence e WHERE e.dispute_id = d.id) AS evidence_count
       FROM dispute d
       JOIN guarantee g ON g.id = d.guarantee_id
       LEFT JOIN platform_user au ON au.id = d.assigned_to_user_id
       LEFT JOIN judicial_case jc ON jc.id = d.judicial_case_id
       LEFT JOIN legal_hold lh ON lh.id = d.legal_hold_id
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
              g.issuer_institution_id, au.full_name AS assigned_to_name,
              jc.reference AS judicial_case_reference,
              lh.reference AS legal_hold_reference,
              (SELECT count(*)::int FROM dispute_evidence e WHERE e.dispute_id = d.id) AS evidence_count
       FROM dispute d
       JOIN guarantee g ON g.id = d.guarantee_id
       LEFT JOIN platform_user au ON au.id = d.assigned_to_user_id
       LEFT JOIN judicial_case jc ON jc.id = d.judicial_case_id
       LEFT JOIN legal_hold lh ON lh.id = d.legal_hold_id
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
    const canSeeInternal =
      user.role === "PLATFORM_OPERATOR" ||
      (Boolean(user.institutionId) && rows[0].issuer_institution_id === user.institutionId);
    const [evidence, messages, decisions, parties, history] = await Promise.all([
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
         WHERE m.dispute_id = $1
           AND ($2::boolean OR m.confidentiality <> 'INTERNAL')
         ORDER BY m.created_at ASC`,
        [rows[0].id, canSeeInternal],
      ),
      this.pool.query(
        `SELECT dd.*, u.full_name AS decided_by_name
         FROM dispute_decision dd
         LEFT JOIN platform_user u ON u.id = dd.decided_by_user_id
         WHERE dd.dispute_id = $1 ORDER BY dd.created_at DESC`,
        [rows[0].id],
      ),
      this.pool.query(
        `SELECT p.*, i.legal_name AS institution_name, u.full_name AS user_name
         FROM dispute_party p
         LEFT JOIN institution i ON i.id = p.institution_id
         LEFT JOIN platform_user u ON u.id = p.user_id
         WHERE p.dispute_id = $1 ORDER BY p.created_at ASC`,
        [rows[0].id],
      ),
      this.pool.query(
        `SELECT h.*, u.full_name AS actor_name
         FROM dispute_status_history h
         LEFT JOIN platform_user u ON u.id = h.actor_user_id
         WHERE h.dispute_id = $1 ORDER BY h.created_at ASC`,
        [rows[0].id],
      ),
    ]);
    return {
      ...mapDispute(rows[0]),
      issuerInstitutionId: rows[0].issuer_institution_id ?? null,
      evidence: evidence.rows,
      messages: messages.rows,
      decisions: decisions.rows,
      parties: parties.rows.map((party) => ({
        id: party.id,
        partyRole: party.party_role,
        institutionId: party.institution_id,
        institutionName: party.institution_name,
        userId: party.user_id,
        userName: party.user_name,
        displayName: party.display_name,
      })),
      statusHistory: history.rows.map((entry) => ({
        id: entry.id,
        fromStatus: entry.from_status,
        toStatus: entry.to_status,
        actorName: entry.actor_name,
        reason: entry.reason,
        createdAt: entry.created_at,
      })),
    };
  }

  async createDispute(user: NgelpPrincipal, input: CreateDisputeDto) {
    if (user.role === "REGULATOR") {
      throw new ForbiddenException({ code: "READ_ONLY_ROLE", detail: "Regulator accounts cannot open disputes." });
    }
    const guarantee = await this.getGuarantee(user, input.guaranteeId);
    const caseNumber = `DSP-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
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
      const disputeId = rows[0].id;
      await client.query(
        `INSERT INTO dispute_status_history
           (dispute_id, from_status, to_status, actor_user_id, reason)
         VALUES ($1,NULL,'OPEN',$2,$3)`,
        [disputeId, user.sub, `Dispute opened: ${input.subject.trim()}`],
      );
      const partyRows: Array<[string, string | null, string]> = [
        ["APPLICANT", guarantee.applicantInstitutionId ?? null, guarantee.applicantName],
        ["BENEFICIARY", guarantee.beneficiaryInstitutionId ?? null, guarantee.beneficiaryName],
        ["ISSUER", guarantee.issuerInstitutionId ?? null, guarantee.issuerName],
      ];
      for (const [role, institutionId, displayName] of partyRows) {
        if (!displayName) continue;
        await client.query(
          `INSERT INTO dispute_party
             (dispute_id, party_role, institution_id, display_name)
           VALUES ($1,$2,$3,$4)
           ON CONFLICT DO NOTHING`,
          [disputeId, role, institutionId, displayName],
        );
      }
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "DISPUTE_OPENED",
          entityType: "dispute",
          entityId: disputeId,
          detail: `${caseNumber} on ${guarantee.reference}: ${input.subject}`,
          resultingState: "OPEN",
        },
        client,
      );
      await client.query("COMMIT");

      return mapDispute({
        ...rows[0],
        guarantee_reference: guarantee.reference,
        applicant_name: guarantee.applicantName,
        beneficiary_name: guarantee.beneficiaryName,
        issuer_name: guarantee.issuerName,
        evidence_count: 0,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async addDisputeMessage(user: NgelpPrincipal, disputeId: string, input: DisputeMessageDto) {
    if (user.role === "REGULATOR") {
      throw new ForbiddenException({
        code: "READ_ONLY_ROLE",
        detail: "Regulator accounts cannot post case room messages.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    if (dispute.status === "CLOSED") {
      throw new ConflictException({
        code: "DISPUTE_CLOSED",
        detail: "Closed disputes cannot receive new messages.",
      });
    }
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
    if (user.role === "REGULATOR") {
      throw new ForbiddenException({
        code: "READ_ONLY_ROLE",
        detail: "Regulator accounts cannot submit dispute evidence.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    if (dispute.status === "CLOSED") {
      throw new ConflictException({
        code: "DISPUTE_CLOSED",
        detail: "Closed disputes cannot receive new evidence.",
      });
    }
    let integrityHash: string;
    if (input.documentId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.documentId)) {
        throw new BadRequestException({
          code: "INVALID_DOCUMENT_ID",
          detail: "Referenced documentId must be a valid UUID.",
        });
      }
      const docCheck = await this.pool.query<{ sha256_hash: string }>(
        "SELECT id, sha256_hash FROM document WHERE id = $1 LIMIT 1",
        [input.documentId],
      );
      if (!docCheck.rows[0]) {
        throw new NotFoundException({
          code: "DOCUMENT_NOT_FOUND",
          detail: "Referenced document was not found.",
        });
      }
      integrityHash = docCheck.rows[0].sha256_hash;
    } else {
      integrityHash = createHash("sha256")
        .update(`${dispute.id}|${input.title}|${input.description ?? ""}|${Date.now()}`)
        .digest("hex");
    }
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

  private assertDisputeWriter(user: NgelpPrincipal): void {
    if (user.role === "REGULATOR" || user.role === "PLATFORM_AUDITOR") {
      throw new ForbiddenException({
        code: "READ_ONLY_ROLE",
        detail: "Read-only roles cannot modify dispute workflow state.",
      });
    }
  }

  private async recordDisputeStatus(
    client: import("pg").PoolClient,
    input: {
      disputeId: string;
      fromStatus: string;
      toStatus: string;
      actorUserId: string;
      reason?: string | null;
    },
  ): Promise<void> {
    await client.query(
      `INSERT INTO dispute_status_history
         (dispute_id, from_status, to_status, actor_user_id, reason)
       VALUES ($1,$2,$3,$4,$5)`,
      [
        input.disputeId,
        input.fromStatus,
        input.toStatus,
        input.actorUserId,
        input.reason?.trim() || null,
      ],
    );
  }

  async transitionDispute(
    user: NgelpPrincipal,
    disputeId: string,
    input: DisputeTransitionDto,
  ) {
    this.assertDisputeWriter(user);
    const dispute = await this.getDispute(user, disputeId);
    const target = input.status.trim().toUpperCase();
    if (["COURT_REFERRED", "DECISION_ISSUED", "APPEALED"].includes(target)) {
      throw new BadRequestException({
        code: "DEDICATED_ENDPOINT_REQUIRED",
        detail: `${target} must be recorded through its dedicated authorized operation.`,
      });
    }
    assertDisputeTransition(dispute.status, target);
    if (["RESOLVED", "CLOSED"].includes(target)) {
      const isIssuer =
        user.role === "PLATFORM_OPERATOR" ||
        (Boolean(user.institutionId) &&
          dispute.issuerInstitutionId === user.institutionId);
      if (!isIssuer) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "Only the issuing institution or platform operator may resolve or close a dispute.",
        });
      }
    }
    const responseDeadline = input.responseDeadline ?? null;
    if (responseDeadline && Number.isNaN(new Date(responseDeadline).getTime())) {
      throw new BadRequestException({
        code: "INVALID_RESPONSE_DEADLINE",
        detail: "responseDeadline must be a valid ISO date or timestamp.",
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE dispute
         SET status = $2,
             response_deadline = COALESCE($3, response_deadline),
             updated_at = now()
         WHERE id = $1`,
        [dispute.id, target, responseDeadline],
      );
      await this.recordDisputeStatus(client, {
        disputeId: dispute.id,
        fromStatus: dispute.status,
        toStatus: target,
        actorUserId: user.sub,
        reason: input.note,
      });
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "DISPUTE_STATUS_CHANGED",
          entityType: "dispute",
          entityId: dispute.id,
          detail: `${dispute.caseNumber} -> ${target}${input.note ? `: ${input.note}` : ""}`,
          previousState: dispute.status,
          resultingState: target,
        },
        client,
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.getDispute(user, dispute.id);
  }

  async assignDispute(
    user: NgelpPrincipal,
    disputeId: string,
    input: DisputeAssignmentDto,
  ) {
    if (!["PLATFORM_OPERATOR", "ISSUER_APPROVER", "INSTITUTION_ADMIN"].includes(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized dispute manager may assign a dispute officer.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    if (
      user.role !== "PLATFORM_OPERATOR" &&
      dispute.issuerInstitutionId !== user.institutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Only the issuing institution or platform operator may assign this dispute.",
      });
    }
    if (!input.assignedToUserId && !input.assignedToEmail) {
      throw new BadRequestException({
        code: "ASSIGNEE_REQUIRED",
        detail: "Provide assignedToUserId or assignedToEmail.",
      });
    }
    const assignee = await this.pool.query<{ id: string; institution_id: string | null }>(
      input.assignedToUserId
        ? "SELECT id, institution_id FROM platform_user WHERE id = $1 LIMIT 1"
        : "SELECT id, institution_id FROM platform_user WHERE lower(email) = lower($1) LIMIT 1",
      [input.assignedToUserId ?? input.assignedToEmail],
    );
    if (!assignee.rows[0]) {
      throw new NotFoundException({
        code: "ASSIGNEE_NOT_FOUND",
        detail: "The selected officer account was not found.",
      });
    }
    if (
      user.role !== "PLATFORM_OPERATOR" &&
      assignee.rows[0].institution_id !== dispute.issuerInstitutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_ASSIGNEE",
        detail: "Dispute officers must belong to the issuing institution.",
      });
    }
    await this.pool.query(
      "UPDATE dispute SET assigned_to_user_id = $2, updated_at = now() WHERE id = $1",
      [dispute.id, assignee.rows[0].id],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: dispute.issuerInstitutionId ?? user.institutionId,
      action: "DISPUTE_ASSIGNED",
      entityType: "dispute",
      entityId: dispute.id,
      detail: `${dispute.caseNumber} assigned to ${assignee.rows[0].id}`,
    });
    return this.getDispute(user, dispute.id);
  }

  async respondToDispute(
    user: NgelpPrincipal,
    disputeId: string,
    input: DisputeResponseDto,
  ) {
    this.assertDisputeWriter(user);
    const dispute = await this.getDispute(user, disputeId);
    if (dispute.status !== "RESPONSE_REQUIRED") {
      throw new ConflictException({
        code: "RESPONSE_NOT_REQUIRED",
        detail: `A response cannot be submitted while the dispute is ${dispute.status}.`,
      });
    }
    if (input.documentId) {
      const document = await this.pool.query(
        "SELECT id FROM document WHERE id = $1 LIMIT 1",
        [input.documentId],
      );
      if (!document.rows[0]) {
        throw new NotFoundException({
          code: "DOCUMENT_NOT_FOUND",
          detail: "Referenced response document was not found.",
        });
      }
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO dispute_message
           (dispute_id, sender_user_id, message, confidentiality)
         VALUES ($1,$2,$3,'PARTIES')`,
        [dispute.id, user.sub, input.response.trim()],
      );
      if (input.documentId) {
        await client.query(
          `INSERT INTO dispute_evidence
             (dispute_id, document_id, submitted_by_user_id, category, title, description, integrity_hash)
           SELECT $1, d.id, $2, 'RESPONSE', 'Dispute response attachment', NULL, d.sha256_hash
           FROM document d WHERE d.id = $3`,
          [dispute.id, user.sub, input.documentId],
        );
      }
      await client.query(
        `UPDATE dispute
         SET status = 'RESPONSE_SUBMITTED', response_submitted_at = now(),
             response_deadline = COALESCE($2, response_deadline), updated_at = now()
         WHERE id = $1`,
        [dispute.id, input.responseDeadline ?? null],
      );
      await this.recordDisputeStatus(client, {
        disputeId: dispute.id,
        fromStatus: dispute.status,
        toStatus: "RESPONSE_SUBMITTED",
        actorUserId: user.sub,
        reason: "Counterparty response submitted",
      });
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "DISPUTE_RESPONSE_SUBMITTED",
          entityType: "dispute",
          entityId: dispute.id,
          detail: `Response submitted on ${dispute.caseNumber}`,
          previousState: dispute.status,
          resultingState: "RESPONSE_SUBMITTED",
        },
        client,
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.getDispute(user, dispute.id);
  }

  async escalateDispute(
    user: NgelpPrincipal,
    disputeId: string,
    input: DisputeEscalationDto,
  ) {
    if (!["PLATFORM_OPERATOR", "ISSUER_APPROVER", "ISSUER_SIGNATORY", "INSTITUTION_ADMIN"].includes(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized officer may escalate a dispute.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    if (
      user.role !== "PLATFORM_OPERATOR" &&
      dispute.issuerInstitutionId !== user.institutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Only the issuing institution or platform operator may escalate this dispute.",
      });
    }
    assertDisputeTransition(dispute.status, "ESCALATED");
    if (input.responseDeadline && Number.isNaN(new Date(input.responseDeadline).getTime())) {
      throw new BadRequestException({
        code: "INVALID_RESPONSE_DEADLINE",
        detail: "responseDeadline must be a valid ISO date or timestamp.",
      });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE dispute
         SET status = 'ESCALATED', escalated_at = now(), escalation_reason = $2,
             response_deadline = COALESCE($3, response_deadline), updated_at = now()
         WHERE id = $1`,
        [dispute.id, input.reason.trim(), input.responseDeadline ?? null],
      );
      await this.recordDisputeStatus(client, {
        disputeId: dispute.id,
        fromStatus: dispute.status,
        toStatus: "ESCALATED",
        actorUserId: user.sub,
        reason: input.reason,
      });
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: dispute.issuerInstitutionId ?? user.institutionId,
          action: "DISPUTE_ESCALATED",
          entityType: "dispute",
          entityId: dispute.id,
          detail: `${dispute.caseNumber}: ${input.reason}`,
          previousState: dispute.status,
          resultingState: "ESCALATED",
        },
        client,
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.getDispute(user, dispute.id);
  }

  async addDisputeInternalNote(
    user: NgelpPrincipal,
    disputeId: string,
    input: DisputeInternalNoteDto,
  ) {
    if (!["PLATFORM_OPERATOR", "ISSUER_APPROVER", "ISSUER_CHECKER", "ISSUER_MAKER", "ISSUER_OFFICER", "INSTITUTION_ADMIN"].includes(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only institution officers may add restricted internal notes.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    if (
      user.role !== "PLATFORM_OPERATOR" &&
      dispute.issuerInstitutionId !== user.institutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Internal notes are restricted to the issuing institution.",
      });
    }
    const { rows } = await this.pool.query(
      `INSERT INTO dispute_message
         (dispute_id, sender_user_id, message, confidentiality)
       VALUES ($1,$2,$3,'INTERNAL')
       RETURNING *`,
      [dispute.id, user.sub, input.note.trim()],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: dispute.issuerInstitutionId ?? user.institutionId,
      action: "DISPUTE_INTERNAL_NOTE_ADDED",
      entityType: "dispute",
      entityId: dispute.id,
      detail: `Restricted note added to ${dispute.caseNumber}`,
    });
    return rows[0];
  }

  async closeDispute(
    user: NgelpPrincipal,
    disputeId: string,
    input: DisputeClosureDto,
  ) {
    if (!["PLATFORM_OPERATOR", "ISSUER_APPROVER", "ISSUER_SIGNATORY", "INSTITUTION_ADMIN"].includes(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized officer may close a dispute.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    if (
      user.role !== "PLATFORM_OPERATOR" &&
      dispute.issuerInstitutionId !== user.institutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Only the issuing institution or platform operator may close this dispute.",
      });
    }
    assertDisputeTransition(dispute.status, "CLOSED");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE dispute
         SET status = 'CLOSED', closure_reason = $2, resolution_summary = $2, updated_at = now()
         WHERE id = $1`,
        [dispute.id, input.reason.trim()],
      );
      await this.recordDisputeStatus(client, {
        disputeId: dispute.id,
        fromStatus: dispute.status,
        toStatus: "CLOSED",
        actorUserId: user.sub,
        reason: input.reason,
      });
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: dispute.issuerInstitutionId ?? user.institutionId,
          action: "DISPUTE_CLOSED",
          entityType: "dispute",
          entityId: dispute.id,
          detail: `${dispute.caseNumber}: ${input.reason}`,
          previousState: dispute.status,
          resultingState: "CLOSED",
        },
        client,
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.getDispute(user, dispute.id);
  }

  async referDisputeToCourt(
    user: NgelpPrincipal,
    disputeId: string,
    input: DisputeCourtReferralDto,
  ) {
    if (!["PLATFORM_OPERATOR", "ISSUER_APPROVER", "ISSUER_SIGNATORY", "INSTITUTION_ADMIN"].includes(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized officer may refer a dispute to court.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    if (
      user.role !== "PLATFORM_OPERATOR" &&
      dispute.issuerInstitutionId !== user.institutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Only the issuing institution or platform operator may refer this dispute.",
      });
    }
    assertCourtReferralAllowed({
      currentStatus: dispute.status,
      judicialCaseId: dispute.judicialCaseId,
    });
    if (!dispute.issuerInstitutionId) {
      throw new ConflictException({
        code: "ISSUER_SCOPE_REQUIRED",
        detail: "The dispute guarantee has no issuing institution.",
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_judicial_case')::text AS seq",
      );
      const reference = `JC-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const judicial = await client.query<{ id: string }>(
        `INSERT INTO judicial_case
           (reference, court_case_number, court_name, case_type, guarantee_id, claim_id,
            dispute_id, issuer_institution_id, external_reference, filing_date, notes,
            created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING id`,
        [
          reference,
          input.courtCaseNumber?.trim() || null,
          input.courtName.trim(),
          (input.caseType ?? "CIVIL").toUpperCase(),
          dispute.guaranteeId,
          dispute.claimId,
          dispute.id,
          dispute.issuerInstitutionId,
          input.externalReference?.trim() || null,
          input.filingDate ?? null,
          input.notes?.trim() || null,
          user.sub,
        ],
      );
      await client.query(
        `UPDATE dispute
         SET status = 'COURT_REFERRED', judicial_case_id = $2, court_referred_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [dispute.id, judicial.rows[0].id],
      );
      await this.recordDisputeStatus(client, {
        disputeId: dispute.id,
        fromStatus: dispute.status,
        toStatus: "COURT_REFERRED",
        actorUserId: user.sub,
        reason: `Referred to ${input.courtName.trim()}`,
      });
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: dispute.issuerInstitutionId,
          action: "DISPUTE_COURT_REFERRED",
          entityType: "dispute",
          entityId: dispute.id,
          detail: `${dispute.caseNumber} referred to ${input.courtName.trim()} as ${reference}`,
          previousState: dispute.status,
          resultingState: "COURT_REFERRED",
        },
        client,
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.getDispute(user, dispute.id);
  }

  async decideDispute(user: NgelpPrincipal, disputeId: string, input: DisputeDecisionDto) {
    if (!["PLATFORM_OPERATOR", "ISSUER_APPROVER", "INSTITUTION_ADMIN"].includes(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized dispute reviewers may record a dispute decision.",
      });
    }
    const dispute = await this.getDispute(user, disputeId);
    if (
      user.role !== "PLATFORM_OPERATOR" &&
      dispute.issuerInstitutionId !== user.institutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Only the issuing institution or platform operator may decide this dispute.",
      });
    }
    assertDisputeDecisionAllowed({
      currentStatus: dispute.status,
      isAppeal: input.isAppeal,
    });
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
      await this.recordDisputeStatus(client, {
        disputeId: dispute.id,
        fromStatus: dispute.status,
        toStatus: nextStatus,
        actorUserId: user.sub,
        reason: `${input.decision}: ${input.reason}`,
      });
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
    const isGlobal =
      user.role === "PLATFORM_OPERATOR" ||
      user.role === "REGULATOR" ||
      user.role === "PLATFORM_AUDITOR" ||
      user.role === "SYSTEM_FINANCE_MANAGER";
    const isSupport = user.role === "SUPPORT";
    const conditions: string[] = [
      `($1::boolean
        OR ($2::boolean AND (entity_type IN ('support_ticket','support_access_grant','platform_user','integration_config') OR action LIKE 'SUPPORT_%'))
        OR institution_id = $3
        OR lower(actor_email) = lower($4))`,
    ];
    const values: unknown[] = [isGlobal, isSupport, user.institutionId, user.email];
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
              amount, currency, status, registry_status, discharge_status, issue_date, expiry_date,
              version, signature_status, document_hash, public_visible_amount
       FROM guarantee
       WHERE (upper(reference) = $1 OR upper(coalesce(verification_reference, '')) = $1)
         AND coalesce(registry_status, 'REGISTERED') IN ('REGISTERED', 'DISPUTED', 'SUPERSEDED')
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
        detail: "No matching registered guarantee record was found in the NGELP registry.",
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
      registryStatus: row.registry_status ?? "REGISTERED",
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

function computeRemainingDays(expiryDate: string | Date | null | undefined): number | null {
  if (!expiryDate) return null;
  const target = new Date(expiryDate);
  if (Number.isNaN(target.getTime())) return null;
  const diff = target.getTime() - Date.now();
  return Math.ceil(diff / (24 * 60 * 60 * 1000));
}

function mapGuarantee(row: any) {
  return {
    id: row.id,
    reference: row.reference,
    verificationReference: row.verification_reference || row.reference,
    applicationId: row.application_id,
    issuerGuaranteeNumber: row.issuer_guarantee_number || row.reference,
    issuerConfirmationRef: row.issuer_confirmation_ref,
    issuanceConfirmationId: row.issuance_confirmation_id ?? null,
    signedDocumentId: row.signed_document_id ?? null,
    applicantName: row.applicant_name,
    applicantInstitutionId: row.applicant_institution_id,
    beneficiaryName: row.beneficiary_name,
    beneficiaryInstitutionId: row.beneficiary_institution_id,
    issuerName: row.issuer_name,
    issuerInstitutionId: row.issuer_institution_id,
    guaranteeType: row.guarantee_type,
    productCode: row.product_code ?? null,
    productName: row.product_name ?? null,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    registryStatus: row.registry_status ?? "REGISTERED",
    lifecycleStatus: row.lifecycle_status ?? row.status,
    deliveryStatus: row.delivery_status ?? "DELIVERED",
    dischargeStatus: row.discharge_status ?? "NOT_DISCHARGED",
    dischargedAt: row.discharged_at ?? null,
    deliveredAt: row.delivered_at ?? null,
    receiptAcknowledgedAt: row.receipt_acknowledged_at ?? null,
    termsAcceptedAt: row.terms_accepted_at ?? null,
    termsAcceptanceNote: row.terms_acceptance_note ?? null,
    issueDate: row.issue_date,
    effectiveDate: row.effective_date ?? row.issue_date,
    expiryDate: row.expiry_date,
    remainingDays: computeRemainingDays(row.expiry_date),
    branch: row.branch || "Head Office",
    contractReference: row.contract_reference,
    contractTitle: row.contract_title,
    tenderReference: row.tender_reference ?? null,
    procurementReference: row.procurement_reference ?? null,
    applicationPurpose: row.application_purpose ?? null,
    version: row.version ?? 1,
    signatureStatus: row.signature_status ?? "SIGNED",
    signatureAlgorithm: row.signature_algorithm ?? "RSA-SHA256-ISSUER",
    signatureValidationResult: row.signature_validation_result ?? "VALID",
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
    productCode: guarantee?.product_code ?? null,
    productName: guarantee?.product_name ?? null,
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
    assignedToUserId: row.assigned_to_user_id ?? null,
    assignedToName: row.assigned_to_name ?? null,
    responseDeadline: row.response_deadline ?? null,
    responseSubmittedAt: row.response_submitted_at ?? null,
    escalatedAt: row.escalated_at ?? null,
    escalationReason: row.escalation_reason ?? null,
    judicialCaseId: row.judicial_case_id ?? null,
    judicialCaseReference: row.judicial_case_reference ?? null,
    legalHoldId: row.legal_hold_id ?? null,
    legalHoldReference: row.legal_hold_reference ?? null,
    closureReason: row.closure_reason ?? null,
    evidenceCount: Number(row.evidence_count ?? 0),
    resolutionSummary: row.resolution_summary ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
