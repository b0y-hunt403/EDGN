import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import {
  AssignApplicationDto,
  CreateApplicationDto,
  UpdateDraftApplicationDto,
  WorkflowActionDto,
} from "./workspace.dto";
import {
  APPLICATION_STATES,
  assertSeparationOfDuties,
  assertTransitionAllowed,
  normalizeApplicationStatus,
} from "./workflow-state-machine";

@Injectable()
export class WorkflowService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async createApplication(
    user: NgelpPrincipal,
    input: CreateApplicationDto,
    idempotencyKey?: string,
    correlationId?: string,
  ) {
    if (user.role === "REGULATOR" || user.role === "PLATFORM_OPERATOR" || user.role === "BENEFICIARY_OFFICER" || user.role === "BENEFICIARY") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized applicant organizations may create guarantee applications.",
      });
    }

    if (idempotencyKey) {
      const { rows: idemRows } = await this.pool.query<{ response_body: unknown }>(
        `SELECT response_body FROM idempotency_record
         WHERE idempotency_key = $1 AND actor_user_id = $2 AND method = 'POST' AND path = '/api/v1/applications'
           AND expires_at > now() LIMIT 1`,
        [idempotencyKey, user.sub],
      );
      if (idemRows[0]) return idemRows[0].response_body;
    }

    if (input.effectiveDate && input.expiryDate && input.expiryDate <= input.effectiveDate) {
      throw new BadRequestException({
        code: "INVALID_VALIDITY_DATES",
        detail: "Expiry date must be later than effective date.",
      });
    }

    const applicant = await this.institutionFor(user.institutionId);
    if (!applicant) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "Applicant must belong to an active organization.",
      });
    }

    const issuer = await this.issuerFor(input.issuerCode, input.issuerName);
    if (!issuer) {
      throw new BadRequestException({
        code: "ISSUER_NOT_FOUND",
        detail: "Selected issuing institution is not active or does not exist.",
      });
    }

    const product = await this.resolveProduct(input.productCode, input.guaranteeType);
    if (product) {
      await this.assertIssuerProductEligible(issuer.id, product.id, product.name);
      await this.assertProductRuleValid(product.id, input.amount, input.effectiveDate, input.expiryDate);
    }

    const beneficiaryInst = await this.institutionByName(input.beneficiaryName);
    const isSubmit = input.initialStatus !== "DRAFT";
    const riskLevel = input.amount >= 10_000_000 ? "HIGH" : input.amount >= 3_000_000 ? "MEDIUM" : "LOW";

    // Duplicate detection (SRS 4.18)
    const dupConditions: string[] = [];
    const dupValues: unknown[] = [user.institutionId, input.guaranteeType, input.amount];
    if (input.contractReference?.trim()) {
      dupValues.push(input.contractReference.trim());
      dupConditions.push(`contract_reference = $${dupValues.length}`);
    }
    if (input.tenderReference?.trim()) {
      dupValues.push(input.tenderReference.trim());
      dupConditions.push(`tender_reference = $${dupValues.length}`);
    }
    const dupCheck =
      dupConditions.length > 0
        ? await this.pool.query<{ reference: string; status: string }>(
            `SELECT reference, status FROM guarantee_application
             WHERE applicant_institution_id = $1
               AND guarantee_type = $2
               AND amount = $3
               AND (${dupConditions.join(" OR ")})
               AND status NOT IN ('ISSUER_REJECTED', 'REJECTED', 'WITHDRAWN', 'CANCELLED', 'EXPIRED_UNISSUED')
             LIMIT 1`,
            dupValues,
          )
        : { rows: [] };

    if (isSubmit && dupCheck.rows[0]) {
      throw new ConflictException({
        code: "DUPLICATE_APPLICATION",
        detail: `An active application (${dupCheck.rows[0].reference}) already exists for the same reference, product, and amount.`,
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const seqRes = await client.query<{ seq: string }>("SELECT nextval('seq_ng_app_ref')::text AS seq");
      const year = new Date().getFullYear();
      const reference = `NGELP-APP-${year}-${seqRes.rows[0].seq.padStart(6, "0")}`;

      const ruleVerRes = product
        ? await client.query<{ id: string }>(
            `SELECT id FROM product_rule_version WHERE product_id = $1 AND status = 'PUBLISHED' ORDER BY version_no DESC LIMIT 1`,
            [product.id],
          )
        : { rows: [] };

      const finalStatus = isSubmit ? APPLICATION_STATES.PENDING_MAKER : APPLICATION_STATES.DRAFT;
      const { rows } = await client.query(
        `INSERT INTO guarantee_application
           (reference, product_id, product_code, rule_version_id, applicant_name, applicant_institution_id,
            beneficiary_name, beneficiary_institution_id, issuer_name, issuer_institution_id,
            guarantee_type, amount, currency, contract_reference, contract_title,
            tender_reference, procurement_reference, procurement_authority, bid_closing_date,
            prescribed_form, beneficiary_tin, beneficiary_contact_email, applicant_rep_name, applicant_rep_email,
            tender_value, effective_date, expiry_date, purpose, branch, branch_id,
            status, issuer_decision_status, issuance_confirmation_status, registry_status, delivery_status,
            risk_level, submitted_by, routed_at, acknowledged_by_issuer_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,'PENDING','NOT_STARTED','NOT_REGISTERED','NOT_DELIVERED',$32,$33,
                 CASE WHEN $34::boolean THEN now() ELSE NULL END,
                 CASE WHEN $34::boolean THEN now() ELSE NULL END)
         RETURNING *`,
        [
          reference,
          product?.id ?? null,
          product?.code ?? input.productCode ?? null,
          ruleVerRes.rows[0]?.id ?? null,
          applicant.legal_name,
          user.institutionId,
          input.beneficiaryName.trim(),
          beneficiaryInst?.id ?? null,
          issuer.legal_name,
          issuer.id,
          input.guaranteeType,
          input.amount,
          input.currency?.toUpperCase() || "ETB",
          input.contractReference?.trim() || input.tenderReference?.trim() || null,
          input.contractTitle?.trim() || null,
          input.tenderReference?.trim() || input.contractReference?.trim() || null,
          input.procurementReference?.trim() || null,
          input.procurementAuthority?.trim() || null,
          input.bidClosingDate || null,
          input.prescribedForm?.trim() || null,
          input.beneficiaryTin?.trim() || null,
          input.beneficiaryContactEmail?.trim() || null,
          input.applicantRepName?.trim() || user.email,
          input.applicantRepEmail?.trim() || user.email,
          input.tenderValue ?? null,
          input.effectiveDate || null,
          input.expiryDate || null,
          input.purpose?.trim() || null,
          input.branch?.trim() || "Head Office",
          input.branchId || null,
          finalStatus,
          riskLevel,
          user.sub,
          isSubmit,
        ],
      );
      const appRow = rows[0];

      if (isSubmit) {
        await this.recordSubmissionRoutingEvents(client, appRow, user, issuer.legal_name, correlationId);
      } else {
        await this.recordAppEvent(client, {
          applicationId: appRow.id,
          actor: user,
          eventType: "APPLICATION_DRAFT_CREATED",
          fromStatus: null,
          toStatus: APPLICATION_STATES.DRAFT,
          summary: `Draft ${reference} saved for ${input.guaranteeType}`,
          internalOnly: false,
          correlationId,
        });
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          tenantId: user.tenantId ?? null,
          action: isSubmit ? "APPLICATION_SUBMITTED" : "APPLICATION_DRAFT_SAVED",
          entityType: "guarantee_application",
          entityId: appRow.id,
          detail: `${reference} (${input.guaranteeType}, ${input.amount} ${appRow.currency}) -> ${issuer.legal_name}`,
          correlationId,
          resultingState: finalStatus,
        },
        client,
      );

      if (idempotencyKey) {
        const hash = createHash("sha256").update(JSON.stringify(input ?? {})).digest("hex");
        await client.query(
          `INSERT INTO idempotency_record
             (idempotency_key, actor_user_id, method, path, request_hash, response_status, response_body)
           VALUES ($1,$2,'POST','/api/v1/applications',$3,201,$4::jsonb)
           ON CONFLICT DO NOTHING`,
          [idempotencyKey, user.sub, hash, JSON.stringify(appRow)],
        );
      }

      await client.query("COMMIT");
      return {
        ...mapAppRow(appRow),
        duplicateWarning: dupCheck.rows[0]?.reference ?? null,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async updateDraft(user: NgelpPrincipal, id: string, input: UpdateDraftApplicationDto) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appRes = await client.query(
        `SELECT * FROM guarantee_application
         WHERE (id::text = $1 OR upper(reference) = upper($1))
           AND applicant_institution_id = $2
         FOR UPDATE`,
        [id, user.institutionId],
      );
      const app = appRes.rows[0];
      if (!app) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Application not found in your organization." });
      }
      if (normalizeApplicationStatus(app.status) !== APPLICATION_STATES.DRAFT) {
        throw new ConflictException({
          code: "INVALID_STATE_TRANSITION",
          detail: "Only DRAFT applications can be edited directly.",
        });
      }
      if (input.expectedVersion !== undefined && Number(app.version) !== Number(input.expectedVersion)) {
        throw new ConflictException({
          code: "CONCURRENT_MODIFICATION",
          detail: "Application was modified concurrently. Refresh and retry.",
        });
      }

      let issuerId = app.issuer_institution_id;
      let issuerName = app.issuer_name;
      if (input.issuerCode || input.issuerName) {
        const issuer = await this.issuerFor(input.issuerCode, input.issuerName ?? app.issuer_name);
        if (!issuer) {
          throw new BadRequestException({ code: "ISSUER_NOT_FOUND", detail: "Selected issuer is not active." });
        }
        issuerId = issuer.id;
        issuerName = issuer.legal_name;
      }

      const nextEffective = input.effectiveDate ?? (app.effective_date ? String(app.effective_date).slice(0, 10) : null);
      const nextExpiry = input.expiryDate ?? (app.expiry_date ? String(app.expiry_date).slice(0, 10) : null);
      if (nextEffective && nextExpiry && nextExpiry <= nextEffective) {
        throw new BadRequestException({ code: "INVALID_VALIDITY_DATES", detail: "Expiry date must be after effective date." });
      }

      const beneficiaryInst = input.beneficiaryName ? await this.institutionByName(input.beneficiaryName) : null;
      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET guarantee_type = COALESCE($2, guarantee_type),
             product_code = COALESCE($3, product_code),
             beneficiary_name = COALESCE($4, beneficiary_name),
             beneficiary_institution_id = COALESCE($5, beneficiary_institution_id),
             issuer_institution_id = $6,
             issuer_name = $7,
             amount = COALESCE($8, amount),
             currency = COALESCE($9, currency),
             contract_reference = COALESCE($10, contract_reference),
             contract_title = COALESCE($11, contract_title),
             tender_reference = COALESCE($12, tender_reference),
             procurement_reference = COALESCE($13, procurement_reference),
             procurement_authority = COALESCE($14, procurement_authority),
             bid_closing_date = COALESCE($15, bid_closing_date),
             prescribed_form = COALESCE($16, prescribed_form),
             beneficiary_tin = COALESCE($17, beneficiary_tin),
             beneficiary_contact_email = COALESCE($18, beneficiary_contact_email),
             tender_value = COALESCE($19, tender_value),
             effective_date = COALESCE($20, effective_date),
             expiry_date = COALESCE($21, expiry_date),
             purpose = COALESCE($22, purpose),
             branch = COALESCE($23, branch),
             version = version + 1,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
          app.id,
          input.guaranteeType ?? null,
          input.productCode ?? null,
          input.beneficiaryName?.trim() ?? null,
          beneficiaryInst?.id ?? null,
          issuerId,
          issuerName,
          input.amount ?? null,
          input.currency?.toUpperCase() ?? null,
          input.contractReference?.trim() ?? null,
          input.contractTitle?.trim() ?? null,
          input.tenderReference?.trim() ?? null,
          input.procurementReference?.trim() ?? null,
          input.procurementAuthority?.trim() ?? null,
          input.bidClosingDate ?? null,
          input.prescribedForm?.trim() ?? null,
          input.beneficiaryTin?.trim() ?? null,
          input.beneficiaryContactEmail?.trim() ?? null,
          input.tenderValue ?? null,
          input.effectiveDate ?? null,
          input.expiryDate ?? null,
          input.purpose?.trim() ?? null,
          input.branch?.trim() ?? null,
        ],
      );

      await this.audit.record({
        actorEmail: user.email,
        actorUserId: user.sub,
        institutionId: user.institutionId,
        action: "APPLICATION_DRAFT_UPDATED",
        entityType: "guarantee_application",
        entityId: app.id,
        detail: `Updated draft ${app.reference}`,
      }, client);

      await client.query("COMMIT");
      return mapAppRow(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async submitDraft(user: NgelpPrincipal, id: string, correlationId?: string) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appRes = await client.query(
        `SELECT * FROM guarantee_application
         WHERE (id::text = $1 OR upper(reference) = upper($1))
           AND applicant_institution_id = $2
         FOR UPDATE`,
        [id, user.institutionId],
      );
      const app = appRes.rows[0];
      if (!app) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Application not found in your organization." });
      }
      if (normalizeApplicationStatus(app.status) !== APPLICATION_STATES.DRAFT) {
        throw new ConflictException({
          code: "INVALID_STATE_TRANSITION",
          detail: `Application ${app.reference} cannot be submitted from state ${app.status}.`,
        });
      }

      const issuer = await this.issuerFor(undefined, app.issuer_name);
      if (!issuer || issuer.id !== app.issuer_institution_id) {
        throw new BadRequestException({ code: "ISSUER_NOT_ACTIVE", detail: "Selected issuer is no longer active." });
      }
      if (app.product_id) {
        await this.assertIssuerProductEligible(issuer.id, app.product_id, app.guarantee_type);
        await this.assertProductRuleValid(
          app.product_id,
          Number(app.amount),
          app.effective_date ? String(app.effective_date).slice(0, 10) : undefined,
          app.expiry_date ? String(app.expiry_date).slice(0, 10) : undefined,
        );
      }

      // Duplicate submission guard
      const refCheck = app.contract_reference || app.tender_reference;
      if (refCheck) {
        const dup = await client.query<{ reference: string }>(
          `SELECT reference FROM guarantee_application
           WHERE id <> $1
             AND applicant_institution_id = $2
             AND guarantee_type = $3
             AND amount = $4
             AND (contract_reference = $5 OR tender_reference = $5)
             AND status NOT IN ('DRAFT', 'ISSUER_REJECTED', 'REJECTED', 'WITHDRAWN', 'CANCELLED')
           LIMIT 1`,
          [app.id, user.institutionId, app.guarantee_type, app.amount, refCheck],
        );
        if (dup.rows[0]) {
          throw new ConflictException({
            code: "DUPLICATE_APPLICATION",
            detail: `An active submitted application (${dup.rows[0].reference}) already exists for this reference and amount.`,
          });
        }
      }

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET status = 'PENDING_MAKER',
             routed_at = now(),
             acknowledged_by_issuer_at = now(),
             submitted_at = now(),
             version = version + 1,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [app.id],
      );

      await this.recordSubmissionRoutingEvents(client, rows[0], user, issuer.legal_name, correlationId);

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "APPLICATION_SUBMITTED",
          entityType: "guarantee_application",
          entityId: app.id,
          detail: `Draft ${app.reference} submitted & routed to ${issuer.legal_name}`,
          correlationId,
          previousState: "DRAFT",
          resultingState: APPLICATION_STATES.PENDING_MAKER,
        },
        client,
      );

      await client.query("COMMIT");
      return mapAppRow(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async withdraw(user: NgelpPrincipal, id: string, reason: string, correlationId?: string) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException({ code: "REASON_REQUIRED", detail: "Provide a withdrawal reason." });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appRes = await client.query(
        `SELECT * FROM guarantee_application
         WHERE (id::text = $1 OR upper(reference) = upper($1))
           AND applicant_institution_id = $2
         FOR UPDATE`,
        [id, user.institutionId],
      );
      const app = appRes.rows[0];
      if (!app) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Application not found." });
      }
      const prev = assertTransitionAllowed(app.status, APPLICATION_STATES.WITHDRAWN, reason);

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET status = 'WITHDRAWN', decision_note = $2, closed_at = now(), version = version + 1, updated_at = now()
         WHERE id = $1 RETURNING *`,
        [app.id, reason.trim()],
      );

      await this.recordAppEvent(client, {
        applicationId: app.id,
        actor: user,
        eventType: "APPLICATION_WITHDRAWN",
        fromStatus: prev,
        toStatus: APPLICATION_STATES.WITHDRAWN,
        summary: `Applicant withdrew application: ${reason.trim()}`,
        internalOnly: false,
        correlationId,
      });

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "APPLICATION_WITHDRAWN",
          entityType: "guarantee_application",
          entityId: app.id,
          detail: `${app.reference} withdrawn: ${reason.trim()}`,
          correlationId,
          previousState: prev,
          resultingState: APPLICATION_STATES.WITHDRAWN,
        },
        client,
      );
      await client.query("COMMIT");
      return mapAppRow(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async respondToInfoRequest(user: NgelpPrincipal, id: string, responseText: string, correlationId?: string) {
    if (!responseText || responseText.trim().length < 3) {
      throw new BadRequestException({ code: "RESPONSE_REQUIRED", detail: "Provide your response details." });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appRes = await client.query(
        `SELECT * FROM guarantee_application
         WHERE (id::text = $1 OR upper(reference) = upper($1))
           AND applicant_institution_id = $2
         FOR UPDATE`,
        [id, user.institutionId],
      );
      const app = appRes.rows[0];
      if (!app) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Application not found." });
      }
      const prev = assertTransitionAllowed(app.status, APPLICATION_STATES.PENDING_MAKER);

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET status = 'PENDING_MAKER', decision_note = $2, version = version + 1, updated_at = now()
         WHERE id = $1 RETURNING *`,
        [app.id, `Applicant response: ${responseText.trim()}`],
      );

      await this.recordAppEvent(client, {
        applicationId: app.id,
        actor: user,
        eventType: "APPLICANT_RESPONDED_TO_INFO_REQUEST",
        fromStatus: prev,
        toStatus: APPLICATION_STATES.PENDING_MAKER,
        summary: `Applicant provided requested information: ${responseText.trim()}`,
        internalOnly: false,
        correlationId,
      });

      await this.notifications.emitForInstitution(
        app.issuer_institution_id,
        {
          category: "workflow",
          title: "Applicant responded to information request",
          message: `${app.reference}: applicant submitted additional information for Maker review.`,
          href: `/bank/applications/${app.id}/maker`,
          entityType: "guarantee_application",
          entityId: app.id,
        },
        client,
      );

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "APPLICATION_INFO_RESPONSE_SUBMITTED",
          entityType: "guarantee_application",
          entityId: app.id,
          detail: `${app.reference}: applicant responded and returned to PENDING_MAKER`,
          correlationId,
          previousState: prev,
          resultingState: APPLICATION_STATES.PENDING_MAKER,
        },
        client,
      );
      await client.query("COMMIT");
      return mapAppRow(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  // ---------------------------------------------------------------------------
  // Issuer Inbox, Assignment & Maker-Checker-Approver Stages
  // ---------------------------------------------------------------------------

  async listIssuerInbox(
    user: NgelpPrincipal,
    query: {
      queue?: string;
      status?: string;
      productCode?: string;
      search?: string;
      branchId?: string;
      assignedToMe?: boolean;
      page?: number;
      size?: number;
    } = {},
  ) {
    if (!user.institutionId && user.role !== "PLATFORM_OPERATOR" && user.role !== "REGULATOR") {
      throw new ForbiddenException({ code: "NO_INSTITUTION_SCOPE", detail: "Institution scope required." });
    }
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const conditions: string[] = [
      `($1::boolean OR ga.issuer_institution_id = $2)`,
      `ga.status <> 'DRAFT'`,
    ];
    const values: unknown[] = [isGlobal, user.institutionId];

    if (query.queue === "maker") {
      conditions.push(`ga.status IN ('SUBMITTED','ROUTED_TO_ISSUER','ISSUER_ACKNOWLEDGED','PENDING_MAKER','MAKER_IN_REVIEW','UNDER_REVIEW','RETURNED_TO_MAKER','RETURNED_TO_APPLICANT','MORE_INFORMATION_REQUIRED')`);
    } else if (query.queue === "checker") {
      conditions.push(`ga.status IN ('PENDING_CHECKER','CHECKER_IN_REVIEW')`);
    } else if (query.queue === "approver") {
      conditions.push(`ga.status IN ('PENDING_APPROVER','APPROVER_IN_REVIEW')`);
    } else if (query.queue === "confirmation") {
      conditions.push(`ga.status IN ('ISSUER_APPROVED','PENDING_ISSUANCE_CONFIRMATION','APPROVED','PENDING_SIGNATURE','REGISTRY_EXCEPTION')`);
    }

    if (query.status) {
      values.push(query.status);
      conditions.push(`ga.status = $${values.length}`);
    }
    if (query.productCode) {
      values.push(query.productCode.toUpperCase());
      conditions.push(`ga.product_code = $${values.length}`);
    }
    if (query.branchId) {
      values.push(query.branchId);
      conditions.push(`ga.branch_id::text = $${values.length}`);
    }
    if (query.assignedToMe) {
      values.push(user.sub);
      conditions.push(`ga.assigned_to_user_id = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(ga.reference) LIKE $${values.length} OR lower(ga.applicant_name) LIKE $${values.length} OR lower(ga.beneficiary_name) LIKE $${values.length} OR lower(coalesce(ga.tender_reference, ga.contract_reference, '')) LIKE $${values.length})`,
      );
    }

    const limit = Math.min(Math.max(query.size ?? 50, 1), 200);
    const offset = Math.max(query.page ?? 0, 0) * limit;
    const where = conditions.join(" AND ");

    const [countRes, rowsRes] = await Promise.all([
      this.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM guarantee_application ga WHERE ${where}`, values),
      this.pool.query(
        `SELECT ga.*, u.full_name AS assigned_to_name
         FROM guarantee_application ga
         LEFT JOIN platform_user u ON u.id = ga.assigned_to_user_id
         WHERE ${where}
         ORDER BY ga.updated_at DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset],
      ),
    ]);

    return {
      content: rowsRes.rows.map(mapAppRow),
      totalElements: countRes.rows[0]?.count ?? rowsRes.rows.length,
      page: query.page ?? 0,
      size: limit,
    };
  }

  async assignApplication(user: NgelpPrincipal, id: string, input: AssignApplicationDto, correlationId?: string) {
    if (!["INSTITUTION_ADMIN", "BRANCH_MANAGER", "ISSUER_MAKER", "ISSUER_CHECKER", "ISSUER_APPROVER"].includes(user.role)) {
      throw new ForbiddenException({ code: "FORBIDDEN", detail: "Not authorized to assign applications." });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const appRes = await client.query(
        `SELECT * FROM guarantee_application WHERE (id::text = $1 OR upper(reference) = upper($1)) AND issuer_institution_id = $2 FOR UPDATE`,
        [id, user.institutionId],
      );
      const app = appRes.rows[0];
      if (!app) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Application not found in your issuing institution." });
      }
      const assigneeRes = await client.query<{ id: string; full_name: string; email: string; institution_id: string | null; status: string }>(
        "SELECT id, full_name, email, institution_id, status FROM platform_user WHERE id = $1 LIMIT 1",
        [input.assigneeUserId],
      );
      const assignee = assigneeRes.rows[0];
      if (!assignee || assignee.institution_id !== user.institutionId || assignee.status !== "ACTIVE") {
        throw new ForbiddenException({ code: "INVALID_ASSIGNEE", detail: "Assignee must be an active user of your institution." });
      }

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET assigned_to_user_id = $2,
             branch_id = COALESCE($3, branch_id),
             version = version + 1,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [app.id, assignee.id, input.branchId || null],
      );

      await this.recordAppEvent(client, {
        applicationId: app.id,
        actor: user,
        eventType: "APPLICATION_ASSIGNED",
        fromStatus: app.status,
        toStatus: app.status,
        summary: `Assigned to ${assignee.full_name} (${assignee.email})${input.reason ? `: ${input.reason}` : ""}`,
        internalOnly: true,
        correlationId,
      });

      await this.notifications.emit({
        userId: assignee.id,
        institutionId: user.institutionId,
        category: "workflow",
        title: "Application assigned to you",
        message: `${app.reference} (${app.guarantee_type}) has been assigned to you.`,
        href: `/bank/applications/${app.id}/maker`,
        entityType: "guarantee_application",
        entityId: app.id,
      }, client);

      await this.audit.record({
        actorEmail: user.email,
        actorUserId: user.sub,
        institutionId: user.institutionId,
        action: "APPLICATION_ASSIGNED",
        entityType: "guarantee_application",
        entityId: app.id,
        detail: `${app.reference} assigned to ${assignee.email}`,
        correlationId,
      }, client);

      await client.query("COMMIT");
      return mapAppRow(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async makerAction(
    user: NgelpPrincipal,
    id: string,
    action: "START_REVIEW" | "SAVE_REVIEW" | "REQUEST_INFO" | "SUBMIT_TO_CHECKER",
    input: WorkflowActionDto,
    correlationId?: string,
  ) {
    if (user.role !== "ISSUER_MAKER") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized Issuer Maker may perform Maker review actions.",
      });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const app = await this.lockIssuerApp(client, user, id, input.expectedVersion);
      const current = normalizeApplicationStatus(app.status);

      if (action === "SAVE_REVIEW") {
        const savableStates: string[] = [
          APPLICATION_STATES.PENDING_MAKER,
          APPLICATION_STATES.MAKER_IN_REVIEW,
          APPLICATION_STATES.RETURNED_TO_MAKER,
        ];
        if (!savableStates.includes(current)) {
          throw new ConflictException({ code: "INVALID_STATE_TRANSITION", detail: `Cannot save maker notes in state ${current}.` });
        }
        await client.query(
          `INSERT INTO application_review (application_id, institution_id, stage, reviewer_user_id, decision, comments, checklist_json, internal_only, correlation_id)
           VALUES ($1,$2,'MAKER',$3,'NOTES_SAVED',$4,$5::jsonb,TRUE,$6)`,
          [app.id, user.institutionId, user.sub, input.notes?.trim() || input.reason?.trim() || null, JSON.stringify(input.checklist ?? {}), correlationId ?? null],
        );
        await client.query("COMMIT");
        return mapAppRow(app);
      }

      const target =
        action === "START_REVIEW"
          ? APPLICATION_STATES.MAKER_IN_REVIEW
          : action === "REQUEST_INFO"
            ? APPLICATION_STATES.RETURNED_TO_APPLICANT
            : APPLICATION_STATES.PENDING_CHECKER;

      assertTransitionAllowed(current, target, input.reason || input.notes);

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET status = $2,
             maker_user_id = $3,
             assigned_to_user_id = $3,
             decision_note = COALESCE($4, decision_note),
             version = version + 1,
             updated_at = now()
         WHERE id = $1 RETURNING *`,
        [app.id, target, user.sub, (input.reason || input.notes)?.trim() || null],
      );

      await client.query(
        `INSERT INTO application_review (application_id, institution_id, stage, reviewer_user_id, decision, comments, checklist_json, internal_only, correlation_id)
         VALUES ($1,$2,'MAKER',$3,$4,$5,$6::jsonb,$7,$8)`,
        [
          app.id,
          user.institutionId,
          user.sub,
          target,
          (input.reason || input.notes)?.trim() || null,
          JSON.stringify(input.checklist ?? {}),
          action !== "REQUEST_INFO",
          correlationId ?? null,
        ],
      );

      await this.recordAppEvent(client, {
        applicationId: app.id,
        actor: user,
        eventType: `MAKER_${action}`,
        fromStatus: current,
        toStatus: target,
        summary:
          action === "START_REVIEW"
            ? "Issuer Maker started application review"
            : action === "REQUEST_INFO"
              ? `Returned to applicant for additional information: ${input.reason?.trim()}`
              : "Issuer Maker completed review and submitted to Checker",
        internalOnly: false,
        correlationId,
      });

      if (action === "REQUEST_INFO") {
        await this.notifications.emitForInstitution(
          app.applicant_institution_id,
          {
            category: "workflow",
            title: "Additional information requested",
            message: `${app.reference}: ${input.reason?.trim()}`,
            href: `/applicant/applications/${app.id}`,
            entityType: "guarantee_application",
            entityId: app.id,
          },
          client,
        );
      } else if (action === "SUBMIT_TO_CHECKER") {
        await this.notifications.emitForInstitution(
          app.issuer_institution_id,
          {
            category: "workflow",
            title: "Application awaiting Checker review",
            message: `${app.reference} has been prepared by Maker and is ready for independent Checker review.`,
            href: `/bank/applications/${app.id}/checker`,
            entityType: "guarantee_application",
            entityId: app.id,
          },
          client,
        );
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: `APPLICATION_${target}`,
          entityType: "guarantee_application",
          entityId: app.id,
          detail: `${app.reference}: ${current} -> ${target}`,
          correlationId,
          previousState: current,
          resultingState: target,
        },
        client,
      );

      await client.query("COMMIT");
      return mapAppRow(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async checkerAction(
    user: NgelpPrincipal,
    id: string,
    action: "START_REVIEW" | "RETURN_TO_MAKER" | "SUBMIT_TO_APPROVER",
    input: WorkflowActionDto,
    correlationId?: string,
  ) {
    if (user.role !== "ISSUER_CHECKER") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized Issuer Checker may perform Checker actions.",
      });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const app = await this.lockIssuerApp(client, user, id, input.expectedVersion);
      assertSeparationOfDuties({
        stage: "CHECKER",
        actorUserId: user.sub,
        makerUserId: app.maker_user_id,
        checkerUserId: app.checker_user_id,
      });

      const current = normalizeApplicationStatus(app.status);
      const target =
        action === "START_REVIEW"
          ? APPLICATION_STATES.CHECKER_IN_REVIEW
          : action === "RETURN_TO_MAKER"
            ? APPLICATION_STATES.RETURNED_TO_MAKER
            : APPLICATION_STATES.PENDING_APPROVER;

      assertTransitionAllowed(current, target, input.reason || input.notes);

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET status = $2,
             checker_user_id = $3,
             assigned_to_user_id = $3,
             decision_note = COALESCE($4, decision_note),
             version = version + 1,
             updated_at = now()
         WHERE id = $1 RETURNING *`,
        [app.id, target, user.sub, (input.reason || input.notes)?.trim() || null],
      );

      await client.query(
        `INSERT INTO application_review (application_id, institution_id, stage, reviewer_user_id, decision, comments, checklist_json, internal_only, correlation_id)
         VALUES ($1,$2,'CHECKER',$3,$4,$5,$6::jsonb,TRUE,$7)`,
        [
          app.id,
          user.institutionId,
          user.sub,
          target,
          (input.reason || input.notes)?.trim() || null,
          JSON.stringify(input.checklist ?? {}),
          correlationId ?? null,
        ],
      );

      await this.recordAppEvent(client, {
        applicationId: app.id,
        actor: user,
        eventType: `CHECKER_${action}`,
        fromStatus: current,
        toStatus: target,
        summary:
          action === "START_REVIEW"
            ? "Issuer Checker started independent review"
            : action === "RETURN_TO_MAKER"
              ? `Checker returned application to Maker: ${input.reason?.trim()}`
              : "Checker review completed and forwarded to Approver",
        internalOnly: action === "RETURN_TO_MAKER",
        correlationId,
      });

      if (action === "SUBMIT_TO_APPROVER") {
        await this.notifications.emitForInstitution(
          app.issuer_institution_id,
          {
            category: "workflow",
            title: "Application awaiting Approver decision",
            message: `${app.reference} passed Checker review and awaits Approver decision.`,
            href: `/bank/applications/${app.id}/sign`,
            entityType: "guarantee_application",
            entityId: app.id,
          },
          client,
        );
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: `APPLICATION_${target}`,
          entityType: "guarantee_application",
          entityId: app.id,
          detail: `${app.reference}: ${current} -> ${target}`,
          correlationId,
          previousState: current,
          resultingState: target,
        },
        client,
      );

      await client.query("COMMIT");
      return mapAppRow(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async approverAction(
    user: NgelpPrincipal,
    id: string,
    action: "START_REVIEW" | "APPROVE" | "REJECT" | "RETURN",
    input: WorkflowActionDto,
    correlationId?: string,
  ) {
    const isDirectApprover = user.role === "ISSUER_APPROVER" || user.role === "ISSUER_SIGNATORY";
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const app = await this.lockIssuerApp(client, user, id, input.expectedVersion);

      if (!isDirectApprover) {
        // Check if user holds an active, valid delegation for ISSUER_APPROVER within amount bounds
        const delRes = await client.query<{ max_amount: string | null }>(
          `SELECT max_amount FROM user_delegation
           WHERE institution_id = $1
             AND delegate_user_id = $2
             AND role_code IN ('ISSUER_APPROVER','ISSUER_SIGNATORY')
             AND status = 'ACTIVE'
             AND now() BETWEEN valid_from AND valid_to
             AND (max_amount IS NULL OR max_amount >= $3)
           LIMIT 1`,
          [user.institutionId, user.sub, app.amount],
        );
        if (!delRes.rows[0]) {
          throw new ForbiddenException({
            code: "AUTHORITY_BOUNDARY_VIOLATION",
            detail: "Approver authority or valid delegation within approval limits is required.",
          });
        }
      }

      assertSeparationOfDuties({
        stage: "APPROVER",
        actorUserId: user.sub,
        makerUserId: app.maker_user_id,
        checkerUserId: app.checker_user_id,
      });

      // Check configured approval_matrix bounds if institution configured them
      const matrixRes = await client.query<{ min_amount: string; max_amount: string | null; required_stages: string }>(
        `SELECT min_amount, max_amount, required_stages FROM approval_matrix
         WHERE institution_id = $1
           AND status = 'ACTIVE'
           AND (guarantee_type = 'ALL' OR lower(guarantee_type) = lower($2))
           AND min_amount <= $3
           AND (max_amount IS NULL OR max_amount >= $3)
         ORDER BY version_no DESC LIMIT 1`,
        [user.institutionId, app.guarantee_type, app.amount],
      );
      if (matrixRes.rows[0] && action === "APPROVE") {
        const stages = matrixRes.rows[0].required_stages.toUpperCase();
        if (stages.includes("MAKER") && !app.maker_user_id) {
          throw new ConflictException({
            code: "APPROVAL_MATRIX_VIOLATION",
            detail: "Approval policy requires completed Maker review before Approver decision.",
          });
        }
        if (stages.includes("CHECKER") && !app.checker_user_id) {
          throw new ConflictException({
            code: "APPROVAL_MATRIX_VIOLATION",
            detail: "Approval policy requires completed Checker review before Approver decision.",
          });
        }
      }

      const current = normalizeApplicationStatus(app.status);
      const intermediateTarget =
        action === "START_REVIEW"
          ? APPLICATION_STATES.APPROVER_IN_REVIEW
          : action === "APPROVE"
            ? APPLICATION_STATES.ISSUER_APPROVED
            : action === "REJECT"
              ? APPLICATION_STATES.ISSUER_REJECTED
              : APPLICATION_STATES.RETURNED_TO_MAKER;

      assertTransitionAllowed(current, intermediateTarget, input.reason || input.notes);

      const storedStatus =
        action === "APPROVE"
          ? APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION
          : intermediateTarget;

      const issuerDecisionStatus =
        action === "APPROVE"
          ? "APPROVED"
          : action === "REJECT"
            ? "REJECTED"
            : action === "RETURN"
              ? "RETURNED"
              : app.issuer_decision_status;

      const issuanceConfirmationStatus =
        action === "APPROVE" ? "PENDING_CONFIRMATION" : app.issuance_confirmation_status;

      const { rows } = await client.query(
        `UPDATE guarantee_application
         SET status = $2,
             approver_user_id = $3,
             assigned_to_user_id = $3,
             issuer_decision_status = $4,
             issuance_confirmation_status = $5,
             decision_note = COALESCE($6, decision_note),
             closed_at = CASE WHEN $2 = 'ISSUER_REJECTED' THEN now() ELSE closed_at END,
             version = version + 1,
             updated_at = now()
         WHERE id = $1 RETURNING *`,
        [
          app.id,
          storedStatus,
          user.sub,
          issuerDecisionStatus,
          issuanceConfirmationStatus,
          (input.reason || input.notes)?.trim() || null,
        ],
      );

      await client.query(
        `INSERT INTO application_review (application_id, institution_id, stage, reviewer_user_id, decision, comments, checklist_json, internal_only, correlation_id)
         VALUES ($1,$2,'APPROVER',$3,$4,$5,$6::jsonb,TRUE,$7)`,
        [
          app.id,
          user.institutionId,
          user.sub,
          intermediateTarget,
          (input.reason || input.notes)?.trim() || null,
          JSON.stringify(input.checklist ?? {}),
          correlationId ?? null,
        ],
      );

      if (action === "APPROVE" || action === "REJECT") {
        const decisionRef =
          input.issuerDecisionReference?.trim() ||
          `DEC-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
        await client.query(
          `INSERT INTO issuer_decision
             (application_id, institution_id, decision, decided_by_user_id, decision_reference,
              approved_amount, currency, reason, rule_version)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'SRS-v6.1')`,
          [
            app.id,
            app.issuer_institution_id,
            action === "APPROVE" ? "APPROVED" : "REJECTED",
            user.sub,
            decisionRef,
            action === "APPROVE" ? app.amount : 0,
            app.currency || "ETB",
            (input.reason || input.notes)?.trim() || `Decision recorded by ${user.role}`,
          ],
        );
      }

      if (action === "APPROVE") {
        await this.recordAppEvent(client, {
          applicationId: app.id,
          actor: user,
          eventType: "ISSUER_APPROVED",
          fromStatus: current,
          toStatus: APPLICATION_STATES.ISSUER_APPROVED,
          summary: "Issuer internal approval recorded (awaiting authoritative issuance confirmation)",
          internalOnly: false,
          correlationId,
        });
        await this.recordAppEvent(client, {
          applicationId: app.id,
          actor: user,
          eventType: "AWAITING_ISSUANCE_CONFIRMATION",
          fromStatus: APPLICATION_STATES.ISSUER_APPROVED,
          toStatus: APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION,
          summary: "Pending authoritative issuer confirmation and signed instrument from issuing bank",
          internalOnly: false,
          correlationId,
        });
      } else {
        await this.recordAppEvent(client, {
          applicationId: app.id,
          actor: user,
          eventType: `APPROVER_${action}`,
          fromStatus: current,
          toStatus: storedStatus,
          summary:
            action === "START_REVIEW"
              ? "Issuer Approver started decision review"
              : action === "REJECT"
                ? `Issuer rejected application: ${input.reason?.trim()}`
                : `Approver returned application to Maker: ${input.reason?.trim()}`,
          internalOnly: action === "RETURN",
          correlationId,
        });
      }

      if (action === "REJECT" || action === "APPROVE") {
        await this.notifications.emitForInstitution(
          app.applicant_institution_id,
          {
            category: "workflow",
            title: action === "APPROVE" ? "Issuer internal approval recorded" : "Application rejected by issuer",
            message:
              action === "APPROVE"
                ? `${app.reference} received issuer approval and awaits authoritative issuance confirmation.`
                : `${app.reference} was rejected: ${input.reason?.trim()}`,
            href: `/applicant/applications/${app.id}`,
            entityType: "guarantee_application",
            entityId: app.id,
          },
          client,
        );
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: `APPLICATION_${storedStatus}`,
          entityType: "guarantee_application",
          entityId: app.id,
          detail: `${app.reference}: ${current} -> ${storedStatus}`,
          correlationId,
          previousState: current,
          resultingState: storedStatus,
        },
        client,
      );

      await client.query("COMMIT");
      return mapAppRow(rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getApplicationEvents(user: NgelpPrincipal, id: string) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows: appRows } = await this.pool.query(
      `SELECT id, applicant_institution_id, issuer_institution_id, beneficiary_institution_id, beneficiary_name
       FROM guarantee_application
       WHERE (id::text = $1 OR upper(reference) = upper($1))
         AND ($2::boolean
              OR applicant_institution_id = $3
              OR issuer_institution_id = $3
              OR beneficiary_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(beneficiary_name) = lower($4)))
       LIMIT 1`,
      [id, isGlobal, user.institutionId, inst?.legal_name ?? null],
    );
    const app = appRows[0];
    if (!app) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Application not found." });
    }
    const hideInternal =
      user.role === "APPLICANT" ||
      user.role === "BENEFICIARY_OFFICER" ||
      user.role === "BENEFICIARY";

    const { rows } = await this.pool.query(
      `SELECT id, application_id, actor_name, actor_role, event_type, from_status, to_status,
              summary, internal_only, correlation_id, created_at
       FROM application_event
       WHERE application_id = $1
         AND ($2::boolean = FALSE OR internal_only = FALSE)
       ORDER BY created_at ASC`,
      [app.id, hideInternal],
    );
    return { content: rows, totalElements: rows.length };
  }

  // ---------------------------------------------------------------------------
  // Real Role-Scoped Reporting & Dashboard Aggregations
  // ---------------------------------------------------------------------------

  async reportingDashboard(user: NgelpPrincipal) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR" || user.role === "PLATFORM_AUDITOR";
    const appScope = isGlobal
      ? { clause: "TRUE", values: [] as unknown[] }
      : {
          clause: "(applicant_institution_id = $1 OR issuer_institution_id = $1 OR beneficiary_institution_id = $1)",
          values: [user.institutionId] as unknown[],
        };
    const gScope = isGlobal
      ? { clause: "TRUE", values: [] as unknown[] }
      : {
          clause: "(g.applicant_institution_id = $1 OR g.issuer_institution_id = $1 OR g.beneficiary_institution_id = $1 OR ($2::text IS NOT NULL AND lower(g.beneficiary_name) = lower($2)))",
          values: [user.institutionId, inst?.legal_name ?? null] as unknown[],
        };

    const [
      appRows,
      gStats,
      claimStats,
      disputeStats,
      monthlyTrend,
      weeklyTrend,
      byType,
      instCounts,
      intHealth,
      verifCount,
      feeStats,
    ] = await Promise.all([
      this.pool.query(`SELECT status, count(*)::int AS count FROM guarantee_application WHERE ${appScope.clause} GROUP BY status`, appScope.values),
      this.pool.query(
        `SELECT g.status, g.registry_status, g.discharge_status,
                count(*)::int AS count,
                coalesce(sum(g.amount), 0)::numeric AS face_value
         FROM guarantee g
         WHERE ${gScope.clause}
         GROUP BY g.status, g.registry_status, g.discharge_status`,
        gScope.values,
      ),
      this.pool.query(
        `SELECT c.status, count(*)::int AS count,
                coalesce(sum(c.amount), 0)::numeric AS claimed_amount,
                coalesce(sum(c.approved_amount), 0)::numeric AS approved_amount
         FROM claim c
         JOIN guarantee g ON g.id = c.guarantee_id
         WHERE ${gScope.clause}
         GROUP BY c.status`,
        gScope.values,
      ),
      this.pool.query(
        `SELECT d.status, count(*)::int AS count
         FROM dispute d
         JOIN guarantee g ON g.id = d.guarantee_id
         WHERE ${gScope.clause}
         GROUP BY d.status`,
        gScope.values,
      ),
      this.pool.query(
        `SELECT to_char(date_trunc('month', g.created_at), 'Mon') AS label,
                count(*)::int AS count,
                coalesce(sum(g.amount), 0)::numeric AS amount
         FROM guarantee g
         WHERE ${gScope.clause}
         GROUP BY date_trunc('month', g.created_at), to_char(date_trunc('month', g.created_at), 'Mon')
         ORDER BY date_trunc('month', g.created_at) ASC
         LIMIT 12`,
        gScope.values,
      ),
      this.pool.query(
        `SELECT to_char(d::date, 'Dy') AS label,
                coalesce(count(ae.id), 0)::int AS count
         FROM generate_series(current_date - interval '6 days', current_date, interval '1 day') d
         LEFT JOIN audit_event ae
           ON ae.created_at::date = d::date
          AND ($1::boolean OR ae.institution_id = $2)
         GROUP BY d::date
         ORDER BY d::date ASC`,
        [isGlobal, user.institutionId],
      ),
      this.pool.query(
        `SELECT g.guarantee_type, count(*)::int AS count, coalesce(sum(g.amount), 0)::numeric AS total_amount
         FROM guarantee g
         WHERE ${gScope.clause}
         GROUP BY g.guarantee_type
         ORDER BY count DESC`,
        gScope.values,
      ),
      this.pool.query(
        `SELECT
           count(*) FILTER (WHERE status = 'PENDING_VERIFICATION' OR onboarding_status IN ('PENDING_REVIEW','UNDER_REVIEW'))::int AS pending_institutions,
           count(*) FILTER (WHERE status = 'ACTIVE')::int AS active_institutions,
           count(*) FILTER (WHERE institution_type = 'ISSUER' AND status = 'ACTIVE')::int AS active_issuers
         FROM institution`,
      ),
      this.pool.query(
        `SELECT status, count(*)::int AS count
         FROM integration_config
         WHERE $1::boolean OR institution_id = $2 OR institution_id IS NULL
         GROUP BY status`,
        [isGlobal, user.institutionId],
      ),
      this.pool.query(
        `SELECT count(*)::int AS count
         FROM beneficiary_verification_log bvl
         LEFT JOIN guarantee g ON g.id = bvl.guarantee_id
         WHERE bvl.outcome = 'VERIFIED'
           AND ($1::boolean OR g.applicant_institution_id = $2 OR g.issuer_institution_id = $2 OR g.beneficiary_institution_id = $2)`,
        [isGlobal, user.institutionId],
      ),
      this.pool.query(
        `SELECT coalesce(sum(amount), 0)::numeric AS total_fees,
                coalesce(sum(amount) FILTER (WHERE billing_status = 'PENDING'), 0)::numeric AS pending_fees
         FROM platform_fee_record
         WHERE $1::boolean OR institution_id = $2`,
        [isGlobal, user.institutionId],
      ),
    ]);

    const appMap = Object.fromEntries(appRows.rows.map((r) => [r.status, r.count]));
    const guaranteeByStatus: Record<string, number> = {};
    let totalGuarantees = 0;
    let issuedFaceValue = 0;
    let outstandingValue = 0;
    let expiredCount = 0;
    let dischargedCount = 0;

    for (const row of gStats.rows) {
      guaranteeByStatus[row.status] = (guaranteeByStatus[row.status] ?? 0) + row.count;
      totalGuarantees += row.count;
      issuedFaceValue += Number(row.face_value || 0);
      if (row.discharge_status === "DISCHARGED" || row.status === "RELEASED" || row.status === "DISCHARGED") {
        dischargedCount += row.count;
      } else if (row.status === "EXPIRED") {
        expiredCount += row.count;
      } else {
        outstandingValue += Number(row.face_value || 0);
      }
    }

    const claimByStatus: Record<string, number> = {};
    let totalClaimedAmount = 0;
    let totalApprovedClaimAmount = 0;
    for (const row of claimStats.rows) {
      claimByStatus[row.status] = row.count;
      totalClaimedAmount += Number(row.claimed_amount || 0);
      totalApprovedClaimAmount += Number(row.approved_amount || 0);
    }

    return {
      scope: isGlobal ? "PLATFORM" : "INSTITUTION",
      institutionId: user.institutionId,
      applications: appMap,
      guarantees: guaranteeByStatus,
      claims: claimByStatus,
      disputes: Object.fromEntries(disputeStats.rows.map((r) => [r.status, r.count])),
      totalGuarantees,
      issuedFaceValue,
      outstandingValue,
      totalActiveExposure: outstandingValue,
      expiredCount,
      dischargedCount,
      totalClaimedAmount,
      totalApprovedClaimAmount,
      platformRevenue: {
        totalFees: Number(feeStats.rows[0]?.total_fees ?? 0),
        pendingFees: Number(feeStats.rows[0]?.pending_fees ?? 0),
        currency: "ETB",
      },
      totalPlatformFees: Number(feeStats.rows[0]?.total_fees ?? 0),
      pendingInstitutions: instCounts.rows[0]?.pending_institutions ?? 0,
      activeInstitutions: instCounts.rows[0]?.active_institutions ?? 0,
      activeIssuers: instCounts.rows[0]?.active_issuers ?? 0,
      verifiedChecksCount: verifCount.rows[0]?.count ?? 0,
      integrationHealth: Object.fromEntries(intHealth.rows.map((r) => [r.status, r.count])),
      monthlyTrend: monthlyTrend.rows.map((r) => ({
        label: r.label,
        count: r.count,
        amount: Number(r.amount),
      })),
      weeklyActivity: weeklyTrend.rows.map((r) => ({
        label: r.label,
        value: r.count,
      })),
      byType: byType.rows.map((r) => ({
        guaranteeType: r.guarantee_type,
        count: r.count,
        totalAmount: Number(r.total_amount),
      })),
      asOf: new Date().toISOString(),
    };
  }

  async reportingPortfolio(user: NgelpPrincipal, from?: string, to?: string) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR" || user.role === "PLATFORM_AUDITOR";
    const conditions: string[] = [
      `($1::boolean OR g.applicant_institution_id = $2 OR g.issuer_institution_id = $2 OR g.beneficiary_institution_id = $2 OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3)))`,
    ];
    const values: unknown[] = [isGlobal, user.institutionId, inst?.legal_name ?? null];
    if (from) {
      values.push(from);
      conditions.push(`g.issue_date >= $${values.length}::date`);
    }
    if (to) {
      values.push(to);
      conditions.push(`g.issue_date <= $${values.length}::date`);
    }

    const { rows } = await this.pool.query(
      `SELECT g.currency,
              count(*)::int AS guarantee_count,
              coalesce(sum(g.amount), 0)::numeric AS issued_face_value,
              coalesce(sum(g.amount) FILTER (WHERE g.discharge_status <> 'DISCHARGED' AND g.status NOT IN ('RELEASED','DISCHARGED','EXPIRED')), 0)::numeric AS outstanding_value,
              count(*) FILTER (WHERE g.discharge_status = 'DISCHARGED' OR g.status IN ('RELEASED','DISCHARGED'))::int AS discharged_count
       FROM guarantee g
       WHERE ${conditions.join(" AND ")}
       GROUP BY g.currency`,
      values,
    );
    return { currencies: rows, asOf: new Date().toISOString() };
  }

  async reportingExpiring(user: NgelpPrincipal, withinDays = 30) {
    const inst = await this.institutionFor(user.institutionId);
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR" || user.role === "PLATFORM_AUDITOR";
    const safeDays = Math.min(Math.max(withinDays, 1), 365);
    const { rows } = await this.pool.query(
      `SELECT g.id, g.reference, g.applicant_name, g.beneficiary_name, g.issuer_name,
              g.guarantee_type, g.amount, g.currency, g.expiry_date, g.status,
              (g.expiry_date - current_date)::int AS days_remaining
       FROM guarantee g
       WHERE ($1::boolean OR g.applicant_institution_id = $2 OR g.issuer_institution_id = $2 OR g.beneficiary_institution_id = $2 OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3)))
         AND g.discharge_status <> 'DISCHARGED'
         AND g.status NOT IN ('RELEASED', 'DISCHARGED')
         AND g.expiry_date BETWEEN current_date AND (current_date + ($4 || ' days')::interval)::date
       ORDER BY g.expiry_date ASC`,
      [isGlobal, user.institutionId, inst?.legal_name ?? null, String(safeDays)],
    );
    return { content: rows, totalElements: rows.length };
  }

  // ---------------------------------------------------------------------------
  // Internal Helpers
  // ---------------------------------------------------------------------------

  private async lockIssuerApp(
    client: PoolClient,
    user: NgelpPrincipal,
    id: string,
    expectedVersion?: number,
  ) {
    const { rows } = await client.query(
      `SELECT * FROM guarantee_application
       WHERE (id::text = $1 OR upper(reference) = upper($1))
         AND issuer_institution_id = $2
       FOR UPDATE`,
      [id, user.institutionId],
    );
    const app = rows[0];
    if (!app) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        detail: "Application not found within your issuing institution.",
      });
    }
    if (expectedVersion !== undefined && Number(app.version) !== Number(expectedVersion)) {
      throw new ConflictException({
        code: "CONCURRENT_MODIFICATION",
        detail: "Application was modified concurrently. Refresh and retry.",
      });
    }
    return app;
  }

  private async recordSubmissionRoutingEvents(
    client: PoolClient,
    appRow: Record<string, unknown>,
    user: NgelpPrincipal,
    issuerLegalName: string,
    correlationId?: string,
  ) {
    const appId = String(appRow.id);
    const reference = String(appRow.reference);
    await this.recordAppEvent(client, {
      applicationId: appId,
      actor: user,
      eventType: "APPLICATION_SUBMITTED",
      fromStatus: APPLICATION_STATES.DRAFT,
      toStatus: APPLICATION_STATES.SUBMITTED,
      summary: `Application ${reference} submitted and unique reference generated`,
      internalOnly: false,
      correlationId,
    });
    await this.recordAppEvent(client, {
      applicationId: appId,
      actor: user,
      eventType: "ROUTED_TO_ISSUER",
      fromStatus: APPLICATION_STATES.SUBMITTED,
      toStatus: APPLICATION_STATES.ROUTED_TO_ISSUER,
      summary: `Routed by NGELP exchange to ${issuerLegalName}`,
      internalOnly: false,
      correlationId,
    });
    await this.recordAppEvent(client, {
      applicationId: appId,
      actor: user,
      eventType: "ISSUER_ACKNOWLEDGED_AND_QUEUED",
      fromStatus: APPLICATION_STATES.ROUTED_TO_ISSUER,
      toStatus: APPLICATION_STATES.PENDING_MAKER,
      summary: `Receipt acknowledged by ${issuerLegalName}; queued for Maker review`,
      internalOnly: false,
      correlationId,
    });

    await this.notifications.emitForInstitution(
      String(appRow.issuer_institution_id),
      {
        category: "workflow",
        title: "New guarantee application received",
        message: `${reference} from ${String(appRow.applicant_name)} for ${String(appRow.currency)} ${Number(appRow.amount).toLocaleString()} is awaiting Maker review.`,
        href: `/bank/applications/${appId}/maker`,
        entityType: "guarantee_application",
        entityId: appId,
      },
      client,
    );
  }

  private async assertIssuerProductEligible(issuerId: string, productId: string, productName: string) {
    const anyRows = await this.pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM institution_product_activation WHERE institution_id = $1",
      [issuerId],
    );
    // If the issuer has explicit product activations configured, enforce them strictly
    if ((anyRows.rows[0]?.count ?? 0) > 0) {
      const act = await this.pool.query<{ eligible: boolean; active: boolean }>(
        `SELECT eligible, active FROM institution_product_activation
         WHERE institution_id = $1 AND product_id = $2 LIMIT 1`,
        [issuerId, productId],
      );
      if (!act.rows[0] || !act.rows[0].eligible || !act.rows[0].active) {
        throw new BadRequestException({
          code: "ISSUER_PRODUCT_NOT_ELIGIBLE",
          detail: `Selected issuer is not activated for ${productName}.`,
        });
      }
    }
  }

  private async assertProductRuleValid(
    productId: string,
    amount: number,
    effectiveDate?: string,
    expiryDate?: string,
  ) {
    const { rows } = await this.pool.query<{
      min_amount: string | null;
      max_amount: string | null;
      min_validity_days: number | null;
      max_validity_days: number | null;
    }>(
      `SELECT min_amount, max_amount, min_validity_days, max_validity_days
       FROM product_rule_version
       WHERE product_id = $1 AND status = 'PUBLISHED'
       ORDER BY version_no DESC LIMIT 1`,
      [productId],
    );
    const rule = rows[0];
    if (!rule) return;
    if (rule.min_amount !== null && amount < Number(rule.min_amount)) {
      throw new BadRequestException({
        code: "AMOUNT_BELOW_PRODUCT_MINIMUM",
        detail: `Amount (${amount}) is below the configured minimum (${rule.min_amount}) for this product.`,
      });
    }
    if (rule.max_amount !== null && amount > Number(rule.max_amount)) {
      throw new BadRequestException({
        code: "AMOUNT_ABOVE_PRODUCT_MAXIMUM",
        detail: `Amount (${amount}) exceeds the configured maximum (${rule.max_amount}) for this product.`,
      });
    }
    if (effectiveDate && expiryDate && rule.max_validity_days) {
      const days = Math.round(
        (new Date(expiryDate).getTime() - new Date(effectiveDate).getTime()) / (1000 * 60 * 60 * 24),
      );
      if (days > rule.max_validity_days) {
        throw new BadRequestException({
          code: "VALIDITY_EXCEEDS_PRODUCT_MAX",
          detail: `Validity (${days} days) exceeds the configured maximum (${rule.max_validity_days} days).`,
        });
      }
    }
  }

  private async recordAppEvent(
    client: PoolClient,
    params: {
      applicationId: string;
      actor: NgelpPrincipal;
      eventType: string;
      fromStatus: string | null;
      toStatus: string;
      summary: string;
      internalOnly: boolean;
      correlationId?: string;
    },
  ) {
    await client.query(
      `INSERT INTO application_event
         (application_id, actor_user_id, actor_name, actor_role, actor_institution_id,
          event_type, from_status, to_status, summary, internal_only, correlation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        params.applicationId,
        params.actor.sub,
        params.actor.email,
        params.actor.role,
        params.actor.institutionId,
        params.eventType,
        params.fromStatus,
        params.toStatus,
        params.summary.slice(0, 1000),
        params.internalOnly,
        params.correlationId ?? null,
      ],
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

/* eslint-disable @typescript-eslint/no-explicit-any */
export function mapAppRow(row: any) {
  return {
    id: row.id,
    reference: row.reference,
    productId: row.product_id,
    productCode: row.product_code,
    ruleVersionId: row.rule_version_id ?? null,
    applicantName: row.applicant_name,
    applicantInstitutionId: row.applicant_institution_id,
    beneficiaryName: row.beneficiary_name,
    beneficiaryInstitutionId: row.beneficiary_institution_id,
    beneficiaryTin: row.beneficiary_tin ?? null,
    beneficiaryContactEmail: row.beneficiary_contact_email ?? null,
    issuerName: row.issuer_name,
    issuerInstitutionId: row.issuer_institution_id,
    guaranteeType: row.guarantee_type,
    amount: Number(row.amount),
    currency: row.currency,
    contractReference: row.contract_reference,
    contractTitle: row.contract_title,
    tenderReference: row.tender_reference,
    procurementReference: row.procurement_reference,
    procurementAuthority: row.procurement_authority ?? null,
    bidClosingDate: row.bid_closing_date ?? null,
    prescribedForm: row.prescribed_form ?? null,
    tenderValue: row.tender_value === null ? null : Number(row.tender_value),
    effectiveDate: row.effective_date,
    expiryDate: row.expiry_date,
    purpose: row.purpose,
    branch: row.branch,
    branchId: row.branch_id ?? null,
    assignedToUserId: row.assigned_to_user_id ?? null,
    assignedToName: row.assigned_to_name ?? null,
    decisionNote: row.decision_note,
    collateralStatus: row.collateral_status ?? "PENDING",
    collateralAmount: row.collateral_amount === null ? null : Number(row.collateral_amount),
    riskLevel: row.risk_level ?? "LOW",
    makerUserId: row.maker_user_id,
    checkerUserId: row.checker_user_id,
    approverUserId: row.approver_user_id,
    version: Number(row.version ?? 1),
    status: row.status,
    issuerDecisionStatus: row.issuer_decision_status ?? "PENDING",
    issuanceConfirmationStatus: row.issuance_confirmation_status ?? "NOT_STARTED",
    registryStatus: row.registry_status ?? "NOT_REGISTERED",
    deliveryStatus: row.delivery_status ?? "NOT_DELIVERED",
    submittedAt: row.submitted_at,
    routedAt: row.routed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
