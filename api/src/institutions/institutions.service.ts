import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { MailDeliveryService } from "../auth/mail-delivery.service";
import { hashPassword } from "../auth/password.util";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { ROLE_DEFINITIONS } from "../common/permissions";
import { PG_POOL } from "../database";
import {
  ActivateProductDto,
  AssignBranchMemberDto,
  CreateApprovalMatrixDto,
  CreateBranchDto,
  CreateDelegationDto,
  CreateInstitutionDto,
  CreateInstitutionUserDto,
  CreateSlaRuleDto,
  InviteInstitutionUserDto,
  OnboardingTransitionDto,
  PlatformOnboardInstitutionDto,
  UpdateBranchDto,
  UpdateInstitutionProfileDto,
  UpdateInstitutionUserDto,
} from "./create-institution.dto";

const INITIAL_ROLE_BY_TYPE: Record<string, string> = {
  APPLICANT_ORGANIZATION: "APPLICANT",
  BENEFICIARY: "BENEFICIARY_OFFICER",
  ISSUER: "INSTITUTION_ADMIN",
};

const ALLOWED_ROLES_BY_INSTITUTION_TYPE: Record<string, Set<string>> = {
  APPLICANT_ORGANIZATION: new Set(["APPLICANT", "INSTITUTION_ADMIN"]),
  BENEFICIARY: new Set(["BENEFICIARY_OFFICER", "BENEFICIARY", "INSTITUTION_ADMIN"]),
  ISSUER: new Set([
    "ISSUER_MAKER",
    "ISSUER_CHECKER",
    "ISSUER_APPROVER",
    "ISSUER_SIGNATORY",
    "BRANCH_MANAGER",
    "INSTITUTION_ADMIN",
  ]),
};

const ONBOARDING_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["PENDING_REVIEW", "REJECTED"],
  PENDING_REVIEW: ["UNDER_REVIEW", "APPROVED", "ACTIVE", "REJECTED"],
  PENDING_VERIFICATION: ["UNDER_REVIEW", "APPROVED", "ACTIVE", "REJECTED"],
  UNDER_REVIEW: ["APPROVED", "ACTIVE", "REJECTED", "PENDING_REVIEW"],
  APPROVED: ["ACTIVE", "REJECTED", "SUSPENDED"],
  ACTIVE: ["SUSPENDED", "INACTIVE"],
  SUSPENDED: ["ACTIVE", "INACTIVE"],
  INACTIVE: ["ACTIVE"],
  REJECTED: ["PENDING_REVIEW"],
};

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

@Injectable()
export class InstitutionsService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly config: ConfigService,
    private readonly mailer: MailDeliveryService,
  ) {}

  private resolveTargetInstitution(
    actor: NgelpPrincipal,
    requestedId?: string,
    allowGlobalOperator = false,
  ): string {
    const targetId = requestedId || actor.institutionId || "";
    if (!targetId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An institution context is required for this operation.",
      });
    }
    if (allowGlobalOperator && (actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR")) {
      return targetId;
    }
    if (targetId !== actor.institutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Cross-institution access is denied.",
      });
    }
    return targetId;
  }

  async register(input: CreateInstitutionDto, correlationId?: string) {
    const code =
      input.code?.trim().toUpperCase() ||
      `PENDING-${Date.now().toString(36).toUpperCase()}`;
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");

      const tenantRes = await client.query<{ id: string }>(
        `INSERT INTO tenant (code, name, status)
         VALUES ($1, $2, 'ACTIVE')
         RETURNING id`,
        [code, input.legalName.trim()],
      );
      const tenantId = tenantRes.rows[0].id;

      const { rows } = await client.query(
        `INSERT INTO institution
           (tenant_id, code, legal_name, trading_name, institution_type, status, onboarding_status,
            registration_number, tin, licence_reference, contact_email, contact_phone,
            country_code, region, city, address)
         VALUES ($1,$2,$3,$4,$5,'PENDING_VERIFICATION','PENDING_REVIEW',$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING id, tenant_id, code, status, onboarding_status, created_at`,
        [
          tenantId,
          code,
          input.legalName.trim(),
          input.tradingName?.trim() || null,
          input.institutionType,
          input.registrationNumber?.trim() || null,
          input.tin?.trim() || null,
          input.licenceReference?.trim() || null,
          input.contactEmail.trim().toLowerCase(),
          input.contactPhone?.trim() || null,
          input.countryCode?.trim().toUpperCase().slice(0, 3) || "ETH",
          input.region?.trim() || null,
          input.city?.trim() || null,
          input.address?.trim() || null,
        ],
      );

      await client.query(
        `INSERT INTO institution_onboarding (institution_id, stage, checklist_json)
         VALUES ($1, 'PENDING_REVIEW', $2::jsonb)`,
        [
          rows[0].id,
          JSON.stringify({
            registrationSubmitted: true,
            documentsSubmitted: false,
            complianceValidated: false,
            operatorApproved: false,
          }),
        ],
      );

      await client.query(
        `INSERT INTO institution_onboarding_event
           (institution_id, from_stage, to_stage, actor_email, note, correlation_id)
         VALUES ($1, NULL, 'PENDING_REVIEW', $2, 'Self-service institution registration submitted', $3)`,
        [rows[0].id, input.contactEmail.trim().toLowerCase(), correlationId ?? null],
      );

      let administrator: { email: string; status: string; created: boolean } | null = null;
      let administratorUserId: string | null = null;
      if (input.administrator) {
        const resolvedName =
          input.administrator.fullName?.trim() ||
          [input.administrator.firstName, input.administrator.lastName]
            .filter(Boolean)
            .join(" ")
            .trim();
        if (resolvedName.length < 2) {
          throw new BadRequestException({
            code: "VALIDATION_FAILED",
            detail: "Enter the representative's first and last name.",
          });
        }
        const passwordHash = await hashPassword(input.administrator.password);
        const userResult = await client.query<{ id: string }>(
          `INSERT INTO platform_user
             (email, password_hash, full_name, job_title, phone, status, role_code, institution_id)
           VALUES ($1,$2,$3,$4,$5,'PENDING','PENDING_ONBOARDING',$6)
           ON CONFLICT (email) DO NOTHING
           RETURNING id`,
          [
            input.administrator.email.trim().toLowerCase(),
            passwordHash,
            resolvedName,
            input.administrator.position?.trim() || "Authorized Representative",
            input.administrator.phone?.trim() || null,
            rows[0].id,
          ],
        );
        if ((userResult.rowCount ?? 0) === 0) {
          throw new ConflictException({
            code: "DUPLICATE_ADMINISTRATOR_EMAIL",
            detail:
              "The primary contact email is already registered. Use a different address or contact the platform operator.",
          });
        }
        administratorUserId = userResult.rows[0].id;
        administrator = {
          email: input.administrator.email.trim().toLowerCase(),
          status: "PENDING",
          created: true,
        };
      }

      await this.audit.record(
        {
          actorEmail:
            input.administrator?.email?.trim().toLowerCase() ??
            input.contactEmail.trim().toLowerCase(),
          institutionId: rows[0].id,
          tenantId,
          action: "INSTITUTION_REGISTERED",
          entityType: "institution",
          entityId: rows[0].id,
          detail: `${input.legalName.trim()} (${input.institutionType}) registered pending review`,
          correlationId,
          resultingState: "PENDING_REVIEW",
        },
        client,
      );

      const demoAutoActivate = ["true", "1", "yes"].includes(
        String(this.config.get("DEMO_AUTO_ACTIVATE") ?? "").toLowerCase(),
      );
      if (demoAutoActivate) {
        const actorEmail =
          input.administrator?.email?.trim().toLowerCase() ??
          input.contactEmail.trim().toLowerCase();

        await client.query(
          `UPDATE institution
              SET status = 'ACTIVE', onboarding_status = 'ACTIVE', updated_at = now()
            WHERE id = $1`,
          [rows[0].id],
        );
        await client.query(
          `UPDATE institution_onboarding
              SET stage = 'ACTIVE', decided_at = now(), updated_at = now()
            WHERE institution_id = $1`,
          [rows[0].id],
        );
        await client.query(
          `INSERT INTO institution_onboarding_event
             (institution_id, from_stage, to_stage, actor_email, note, correlation_id)
           VALUES ($1, 'PENDING_REVIEW', 'ACTIVE', $2, 'Demo auto-activation on self-service signup', $3)`,
          [rows[0].id, actorEmail, correlationId ?? null],
        );

        if (administratorUserId) {
          await this.activatePendingUsersForInstitution(
            client,
            {
              id: rows[0].id,
              tenant_id: tenantId,
              institution_type: input.institutionType,
              legal_name: input.legalName.trim(),
            },
            null,
          );
        }

        await this.audit.record(
          {
            actorEmail,
            institutionId: rows[0].id,
            tenantId,
            action: "INSTITUTION_ONBOARDING_ACTIVE",
            entityType: "institution",
            entityId: rows[0].id,
            detail: `${input.legalName.trim()} auto-activated on self-service signup (demo mode)`,
            correlationId,
            resultingState: "ACTIVE",
          },
          client,
        );
      }

      await client.query("COMMIT");
      return {
        ...rows[0],
        status: demoAutoActivate ? "ACTIVE" : rows[0].status,
        onboarding_status: demoAutoActivate ? "ACTIVE" : rows[0].onboarding_status,
        administrator: administrator
          ? { ...administrator, status: demoAutoActivate ? "ACTIVE" : administrator.status }
          : null,
        message: demoAutoActivate
          ? "Registration complete. Your institution and administrator account are active — you can sign in now."
          : "Registration recorded. The institution and its administrator remain pending until verification and approval are complete.",
      };
    } catch (error) {
      await client.query("ROLLBACK");
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          code: "DUPLICATE_REFERENCE",
          detail:
            "An institution with this registration code already exists. Use a different code or contact the platform operator.",
        });
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async onboardByOperator(
    actor: NgelpPrincipal,
    input: PlatformOnboardInstitutionDto,
    correlationId?: string,
  ) {
    if (actor.role !== "PLATFORM_OPERATOR") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only a Platform Operator may initiate controlled institution onboarding.",
      });
    }
    const code =
      input.code?.trim().toUpperCase() ||
      `INST-${Date.now().toString(36).toUpperCase()}`;
    const initialOnboarding = input.initialStatus || "DRAFT";
    const dbStatus = initialOnboarding === "DRAFT" ? "DRAFT" : "PENDING_VERIFICATION";

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const tenantRes = await client.query<{ id: string }>(
        `INSERT INTO tenant (code, name, status) VALUES ($1, $2, 'ACTIVE') RETURNING id`,
        [code, input.legalName.trim()],
      );
      const tenantId = tenantRes.rows[0].id;

      const { rows } = await client.query(
        `INSERT INTO institution
           (tenant_id, code, legal_name, trading_name, institution_type, status, onboarding_status,
            registration_number, tin, licence_reference, contact_email, contact_phone,
            country_code, region, city, address)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         RETURNING *`,
        [
          tenantId,
          code,
          input.legalName.trim(),
          input.tradingName?.trim() || null,
          input.institutionType,
          dbStatus,
          initialOnboarding,
          input.registrationNumber?.trim() || null,
          input.tin?.trim() || null,
          input.licenceReference?.trim() || null,
          input.contactEmail.trim().toLowerCase(),
          input.contactPhone?.trim() || null,
          input.countryCode?.trim().toUpperCase().slice(0, 3) || "ETH",
          input.region?.trim() || null,
          input.city?.trim() || null,
          input.address?.trim() || null,
        ],
      );
      const inst = rows[0];

      await client.query(
        `INSERT INTO institution_onboarding (institution_id, stage, submitted_by, checklist_json)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [
          inst.id,
          initialOnboarding,
          actor.sub,
          JSON.stringify({
            registrationSubmitted: initialOnboarding !== "DRAFT",
            documentsSubmitted: false,
            complianceValidated: false,
            operatorApproved: false,
          }),
        ],
      );

      await client.query(
        `INSERT INTO institution_onboarding_event
           (institution_id, from_stage, to_stage, actor_user_id, actor_email, note, correlation_id)
         VALUES ($1, NULL, $2, $3, $4, 'Institution onboarding record created by Platform Operator', $5)`,
        [inst.id, initialOnboarding, actor.sub, actor.email, correlationId ?? null],
      );

      if (Array.isArray(input.productCodes) && input.productCodes.length > 0) {
        for (const pCode of input.productCodes) {
          const prodRes = await client.query<{ id: string }>(
            "SELECT id FROM guarantee_product WHERE code = $1 LIMIT 1",
            [pCode.trim().toUpperCase()],
          );
          if (prodRes.rows[0]) {
            await client.query(
              `INSERT INTO institution_product_activation
                 (institution_id, product_id, eligible, active, approved_by, reason)
               VALUES ($1,$2,TRUE,FALSE,$3,'Pre-configured during onboarding')
               ON CONFLICT (institution_id, product_id) DO NOTHING`,
              [inst.id, prodRes.rows[0].id, actor.sub],
            );
          }
        }
      }

      let initialInvitation: Record<string, unknown> | null = null;
      if (input.initialAdminEmail) {
        const rawToken = randomBytes(24).toString("hex");
        const adminRole = INITIAL_ROLE_BY_TYPE[input.institutionType] ?? "INSTITUTION_ADMIN";
        const invRes = await client.query<{ id: string; expires_at: Date }>(
          `INSERT INTO user_invitation
             (institution_id, email, full_name, job_title, phone, role_code, token_hash,
              status, invited_by_user_id, expires_at)
           VALUES ($1,$2,$3,'Institution Administrator',$4,$5,$6,'INVITED',$7, now() + interval '72 hours')
           RETURNING id, expires_at`,
          [
            inst.id,
            input.initialAdminEmail.trim().toLowerCase(),
            input.initialAdminName?.trim() || `${inst.legal_name} Admin`,
            input.initialAdminPhone?.trim() || null,
            adminRole,
            sha256Hex(rawToken),
            actor.sub,
          ],
        );
        initialInvitation = {
          id: invRes.rows[0].id,
          email: input.initialAdminEmail.trim().toLowerCase(),
          roleCode: adminRole,
          status: "INVITED",
          expiresAt: invRes.rows[0].expires_at,
          ...(this.isProd() ? {} : { invitationToken: rawToken }),
        };
      }

      await this.audit.record(
        {
          actorEmail: actor.email,
          actorUserId: actor.sub,
          institutionId: inst.id,
          tenantId,
          action: "INSTITUTION_ONBOARDING_CREATED",
          entityType: "institution",
          entityId: inst.id,
          detail: `${inst.legal_name} (${inst.code}) created in ${initialOnboarding}`,
          correlationId,
          resultingState: initialOnboarding,
        },
        client,
      );

      await client.query("COMMIT");
      return {
        ...inst,
        initialInvitation,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          code: "DUPLICATE_REFERENCE",
          detail: "Institution code already exists.",
        });
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async list(status?: string, type?: string, search?: string, page = 0, size = 50) {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (status) {
      values.push(status);
      conditions.push(`(i.status = $${values.length} OR i.onboarding_status = $${values.length})`);
    }
    if (type) {
      values.push(type);
      conditions.push(`i.institution_type = $${values.length}`);
    }
    if (search?.trim()) {
      values.push(`%${search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(i.legal_name) LIKE $${values.length} OR lower(i.code) LIKE $${values.length})`,
      );
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const safeLimit = Math.min(Math.max(size, 1), 200);
    const safeOffset = Math.max(page, 0) * safeLimit;

    const countRes = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM institution i ${where}`,
      values,
    );

    const { rows } = await this.pool.query(
      `SELECT i.id, i.tenant_id, i.code, i.legal_name, i.trading_name, i.institution_type,
              i.status, i.onboarding_status, i.registration_number, i.tin, i.licence_reference,
              i.contact_email, i.contact_phone, i.country_code, i.region, i.city, i.address,
              i.data_sharing_scope, i.created_at, i.updated_at,
              o.stage AS onboarding_stage,
              coalesce((SELECT count(*)::int FROM institution_branch b WHERE b.institution_id = i.id AND b.status = 'ACTIVE'), 0) AS branch_count,
              coalesce((SELECT count(*)::int FROM platform_user u WHERE u.institution_id = i.id AND u.status = 'ACTIVE'), 0) AS active_user_count
       FROM institution i
       LEFT JOIN LATERAL (
         SELECT stage FROM institution_onboarding WHERE institution_id = i.id ORDER BY updated_at DESC LIMIT 1
       ) o ON TRUE
       ${where}
       ORDER BY i.created_at DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, safeLimit, safeOffset],
    );
    return {
      content: rows,
      totalElements: countRes.rows[0]?.count ?? rows.length,
      page,
      size: safeLimit,
    };
  }

  async getById(actor: NgelpPrincipal, id: string) {
    const resolvedId = this.resolveTargetInstitution(actor, id, true);
    const { rows } = await this.pool.query(
      `SELECT i.*, o.stage AS onboarding_stage, o.checklist_json, o.decision_note
       FROM institution i
       LEFT JOIN LATERAL (
         SELECT stage, checklist_json, decision_note
         FROM institution_onboarding WHERE institution_id = i.id ORDER BY updated_at DESC LIMIT 1
       ) o ON TRUE
       WHERE i.id::text = $1 OR upper(i.code) = upper($1)
       LIMIT 1`,
      [resolvedId],
    );
    const inst = rows[0];
    if (!inst) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Institution not found." });
    }
    if (
      actor.role !== "PLATFORM_OPERATOR" &&
      actor.role !== "REGULATOR" &&
      inst.id !== actor.institutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Cannot view another institution's private details.",
      });
    }

    const [events, products, branches, administrators] = await Promise.all([
      this.pool.query(
        `SELECT * FROM institution_onboarding_event WHERE institution_id = $1 ORDER BY created_at DESC`,
        [inst.id],
      ),
      this.pool.query(
        `SELECT ipa.*, gp.code AS product_code, gp.name AS product_name, gp.category
         FROM institution_product_activation ipa
         JOIN guarantee_product gp ON gp.id = ipa.product_id
         WHERE ipa.institution_id = $1
         ORDER BY gp.name ASC`,
        [inst.id],
      ),
      this.pool.query(
        `SELECT * FROM institution_branch WHERE institution_id = $1 ORDER BY name ASC`,
        [inst.id],
      ),
      this.pool.query(
        `SELECT u.id, u.full_name, u.email, u.role_code, u.job_title, u.phone,
                u.status, ub.branch_id, ub.branch_name
         FROM platform_user u
         LEFT JOIN LATERAL (
           SELECT bm.branch_id, b.name AS branch_name
           FROM branch_membership bm
           JOIN institution_branch b ON b.id = bm.branch_id
           WHERE bm.user_id = u.id AND bm.status = 'ACTIVE'
           ORDER BY bm.is_primary DESC, bm.created_at ASC
           LIMIT 1
         ) ub ON TRUE
         WHERE u.institution_id = $1 AND u.role_code IN ('INSTITUTION_ADMIN','BRANCH_MANAGER')
         ORDER BY u.full_name ASC`,
        [inst.id],
      ),
    ]);

    return {
      ...inst,
      administrators: administrators.rows,
      onboardingEvents: events.rows,
      products: products.rows,
      branches: branches.rows,
    };
  }

  async updateProfile(
    actor: NgelpPrincipal,
    id: string,
    input: UpdateInstitutionProfileDto,
  ) {
    const targetId = this.resolveTargetInstitution(actor, id, actor.role === "PLATFORM_OPERATOR");
    if (actor.role !== "PLATFORM_OPERATOR" && actor.role !== "INSTITUTION_ADMIN") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an Institution Administrator or Platform Operator may update institution profile.",
      });
    }
    let safeLogoUrl: string | null = null;
    if (input.logoUrl !== undefined && input.logoUrl.trim()) {
      const trimmedLogo = input.logoUrl.trim();
      if (!/^(\/|https?:\/\/)/i.test(trimmedLogo)) {
        throw new BadRequestException({
          code: "INVALID_LOGO_URL",
          detail: "Logo URL must be a relative path or http(s) URL.",
        });
      }
      safeLogoUrl = trimmedLogo.slice(0, 500);
    }
    const { rows } = await this.pool.query(
      `UPDATE institution
       SET trading_name = COALESCE($2, trading_name),
           contact_email = COALESCE($3, contact_email),
           contact_phone = COALESCE($4, contact_phone),
           region = COALESCE($5, region),
           city = COALESCE($6, city),
           address = COALESCE($7, address),
           data_sharing_scope = COALESCE($8, data_sharing_scope),
           logo_url = COALESCE($9, logo_url),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        targetId,
        input.tradingName?.trim() ?? null,
        input.contactEmail?.trim().toLowerCase() ?? null,
        input.contactPhone?.trim() ?? null,
        input.region?.trim() ?? null,
        input.city?.trim() ?? null,
        input.address?.trim() ?? null,
        actor.role === "PLATFORM_OPERATOR" ? (input.dataSharingScope ?? null) : null,
        safeLogoUrl,
      ],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Institution not found." });
    }
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: targetId,
      action: "INSTITUTION_PROFILE_UPDATED",
      entityType: "institution",
      entityId: targetId,
      detail: `Updated institution profile for ${rows[0].legal_name}`,
    });
    return rows[0];
  }

  async listActiveIssuers(productCode?: string) {
    const params: unknown[] = [];
    let productFilterClause = "";
    if (productCode?.trim()) {
      params.push(productCode.trim().toUpperCase());
      productFilterClause = `
        AND (
          NOT EXISTS (SELECT 1 FROM institution_product_activation ipa0 WHERE ipa0.institution_id = i.id)
          OR EXISTS (
            SELECT 1 FROM institution_product_activation ipa
            JOIN guarantee_product gp ON gp.id = ipa.product_id
            WHERE ipa.institution_id = i.id
              AND gp.code = $1
              AND ipa.eligible = TRUE
              AND ipa.active = TRUE
          )
        )`;
    }
    const { rows } = await this.pool.query(
      `SELECT i.id, i.code, i.legal_name, i.trading_name, i.city, i.region,
              coalesce((
                SELECT json_agg(json_build_object('id', b.id, 'code', b.code, 'name', b.name, 'city', b.city))
                FROM institution_branch b
                WHERE b.institution_id = i.id AND b.status = 'ACTIVE'
              ), '[]'::json) AS branches,
              coalesce((
                SELECT json_agg(json_build_object('code', gp.code, 'name', gp.name, 'eligible', ipa.eligible, 'active', ipa.active))
                FROM institution_product_activation ipa
                JOIN guarantee_product gp ON gp.id = ipa.product_id
                WHERE ipa.institution_id = i.id AND ipa.active = TRUE AND ipa.eligible = TRUE
              ), '[]'::json) AS activated_products
       FROM institution i
       WHERE i.institution_type = 'ISSUER' AND i.status = 'ACTIVE'
       ${productFilterClause}
       ORDER BY i.legal_name ASC`,
      params,
    );
    return { content: rows, totalElements: rows.length };
  }

  async listActiveBeneficiaries() {
    const { rows } = await this.pool.query(
      `SELECT id, code, legal_name, trading_name, tin, registration_number, contact_email, contact_phone, city, region
       FROM institution
       WHERE institution_type = 'BENEFICIARY' AND status = 'ACTIVE'
       ORDER BY legal_name ASC`,
    );
    return { content: rows, totalElements: rows.length };
  }

  async transitionOnboarding(
    actor: NgelpPrincipal,
    id: string,
    input: OnboardingTransitionDto,
    correlationId?: string,
  ) {
    if (actor.role !== "PLATFORM_OPERATOR") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only a Platform Operator may transition institution onboarding state.",
      });
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const prevRes = await client.query<{
        id: string;
        tenant_id: string | null;
        code: string;
        legal_name: string;
        institution_type: string;
        status: string;
        onboarding_status: string;
      }>("SELECT * FROM institution WHERE id = $1 FOR UPDATE", [id]);
      const inst = prevRes.rows[0];
      if (!inst) {
        throw new NotFoundException({ code: "NOT_FOUND", detail: "Institution not found." });
      }
      const fromStage = inst.onboarding_status || inst.status;
      const allowed = ONBOARDING_TRANSITIONS[fromStage] ?? [];
      if (fromStage !== input.targetStatus && !allowed.includes(input.targetStatus)) {
        throw new ConflictException({
          code: "INVALID_STATE_TRANSITION",
          detail: `Cannot transition institution onboarding from ${fromStage} to ${input.targetStatus}.`,
        });
      }

      const dbStatus =
        input.targetStatus === "ACTIVE"
          ? "ACTIVE"
          : ["REJECTED", "SUSPENDED", "INACTIVE", "DRAFT"].includes(input.targetStatus)
            ? input.targetStatus
            : "PENDING_VERIFICATION";

      await client.query(
        `UPDATE institution
         SET status = $2,
             onboarding_status = $3::varchar,
             approved_by_user_id = CASE WHEN $3::varchar IN ('APPROVED','ACTIVE') THEN $4 ELSE approved_by_user_id END,
             approved_at = CASE WHEN $3::varchar IN ('APPROVED','ACTIVE') THEN COALESCE(approved_at, now()) ELSE approved_at END,
             updated_at = now()
         WHERE id = $1`,
        [inst.id, dbStatus, input.targetStatus, actor.sub],
      );

      await client.query(
        `UPDATE institution_onboarding
         SET stage = $2::varchar,
             reviewed_by = COALESCE(reviewed_by, $3),
             approved_by = CASE WHEN $2::varchar IN ('APPROVED','ACTIVE') THEN $3 ELSE approved_by END,
             checklist_json = COALESCE($4::jsonb, checklist_json),
             decision_note = COALESCE($5, decision_note),
             decided_at = now(),
             updated_at = now()
         WHERE institution_id = $1`,
        [
          inst.id,
          input.targetStatus,
          actor.sub,
          input.checklist ? JSON.stringify(input.checklist) : null,
          input.reason?.trim() || null,
        ],
      );

      await client.query(
        `INSERT INTO institution_onboarding_event
           (institution_id, from_stage, to_stage, actor_user_id, actor_email, note, checklist_json, correlation_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
        [
          inst.id,
          fromStage,
          input.targetStatus,
          actor.sub,
          actor.email,
          input.reason?.trim() || `Transitioned to ${input.targetStatus}`,
          JSON.stringify(input.checklist ?? {}),
          correlationId ?? null,
        ],
      );

      if (input.targetStatus === "ACTIVE") {
        await this.activatePendingUsersForInstitution(client, inst, actor.sub);
      } else if (input.targetStatus === "SUSPENDED" || input.targetStatus === "REJECTED" || input.targetStatus === "INACTIVE") {
        await client.query(
          `UPDATE platform_user SET status = $2, updated_at = now() WHERE institution_id = $1`,
          [inst.id, input.targetStatus === "REJECTED" ? "REJECTED" : "SUSPENDED"],
        );
        await client.query(
          `UPDATE user_session SET revoked_at = now() WHERE institution_id = $1 AND revoked_at IS NULL`,
          [inst.id],
        );
      }

      await this.audit.record(
        {
          actorEmail: actor.email,
          actorUserId: actor.sub,
          institutionId: inst.id,
          tenantId: inst.tenant_id,
          action: `INSTITUTION_ONBOARDING_${input.targetStatus}`,
          entityType: "institution",
          entityId: inst.id,
          detail: `${inst.legal_name} (${inst.code}): ${fromStage} -> ${input.targetStatus}${input.reason ? ` (${input.reason})` : ""}`,
          correlationId,
          previousState: fromStage,
          resultingState: input.targetStatus,
        },
        client,
      );

      await client.query("COMMIT");
      return {
        acknowledged: true,
        id: inst.id,
        code: inst.code,
        status: dbStatus,
        onboardingStatus: input.targetStatus,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async changeStatus(
    id: string,
    status: string,
    reason: string | undefined,
    actor: NgelpPrincipal,
    onboardingStage?: string,
    correlationId?: string,
  ) {
    const mappedTarget =
      status === "ACTIVE"
        ? "ACTIVE"
        : status === "SUSPENDED"
          ? "SUSPENDED"
          : status === "REJECTED"
            ? "REJECTED"
            : status === "INACTIVE"
              ? "INACTIVE"
              : status === "UNDER_REVIEW"
                ? "UNDER_REVIEW"
                : status === "APPROVED"
                  ? "APPROVED"
                  : "PENDING_REVIEW";
    const result = await this.transitionOnboarding(
      actor,
      id,
      {
        targetStatus: mappedTarget as OnboardingTransitionDto["targetStatus"],
        reason,
      },
      correlationId,
    );
    return {
      ...result,
      onboardingStage: onboardingStage || result.onboardingStatus,
    };
  }

  private async activatePendingUsersForInstitution(
    client: import("pg").PoolClient,
    inst: { id: string; tenant_id: string | null; institution_type: string; legal_name: string },
    actorSub: string | null,
  ) {
    const defaultRole = INITIAL_ROLE_BY_TYPE[inst.institution_type] ?? "APPLICANT";
    const updatedUsers = await client.query<{ id: string }>(
      `UPDATE platform_user
       SET status = 'ACTIVE',
           email_verified = TRUE,
           role_code = CASE WHEN role_code = 'PENDING_ONBOARDING' THEN $2 ELSE role_code END,
           updated_at = now()
       WHERE institution_id = $1 AND status = 'PENDING'
       RETURNING id`,
      [inst.id, defaultRole],
    );

    const roleRow = await client.query<{ id: string }>(
      "SELECT id FROM role WHERE code = $1 LIMIT 1",
      [defaultRole],
    );
    if (roleRow.rows[0]) {
      for (const u of updatedUsers.rows) {
        await client.query(
          `INSERT INTO institutional_membership
             (user_id, institution_id, tenant_id, role_id, status, is_primary, delegated_by)
           VALUES ($1,$2,$3,$4,'ACTIVE',TRUE,$5)
           ON CONFLICT (user_id, institution_id, role_id) DO UPDATE SET status = 'ACTIVE'`,
          [u.id, inst.id, inst.tenant_id, roleRow.rows[0].id, actorSub],
        );
      }
    }

    await this.notifications.emitForInstitution(
      inst.id,
      {
        category: "security",
        title: "Institution activated",
        message: `${inst.legal_name} is now active on NGELP.`,
        href: inst.institution_type === "ISSUER" ? "/bank" : "/applicant",
        entityType: "institution",
        entityId: inst.id,
      },
      client,
    );
  }

  async listInstitutionProducts(actor: NgelpPrincipal, institutionId: string) {
    const targetId = this.resolveTargetInstitution(actor, institutionId, true);
    const { rows } = await this.pool.query(
      `SELECT gp.id AS product_id, gp.code AS product_code, gp.name AS product_name, gp.category,
              gp.arrangement_type, gp.default_currency,
              coalesce(ipa.eligible, FALSE) AS eligible,
              coalesce(ipa.active, FALSE) AS active,
              ipa.reason, ipa.updated_at AS activated_at
       FROM guarantee_product gp
       LEFT JOIN institution_product_activation ipa
         ON ipa.product_id = gp.id AND ipa.institution_id = $1
       ORDER BY gp.name ASC`,
      [targetId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async activateInstitutionProduct(
    actor: NgelpPrincipal,
    institutionId: string,
    input: ActivateProductDto,
  ) {
    if (actor.role !== "PLATFORM_OPERATOR") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only a Platform Operator may configure institution product eligibility and activation.",
      });
    }
    const prodRes = await this.pool.query<{ id: string; code: string; name: string }>(
      `SELECT id, code, name FROM guarantee_product
       WHERE ($1::text IS NOT NULL AND id::text = $1)
          OR ($2::text IS NOT NULL AND upper(code) = upper($2))
       LIMIT 1`,
      [input.productId ?? null, input.productCode ?? null],
    );
    const product = prodRes.rows[0];
    if (!product) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Guarantee product not found." });
    }
    const { rows } = await this.pool.query(
      `INSERT INTO institution_product_activation
         (institution_id, product_id, eligible, active, approved_by, reason)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (institution_id, product_id) DO UPDATE SET
         eligible = EXCLUDED.eligible,
         active = EXCLUDED.active,
         approved_by = EXCLUDED.approved_by,
         reason = EXCLUDED.reason,
         updated_at = now()
       RETURNING *`,
      [
        institutionId,
        product.id,
        input.eligible,
        input.eligible ? input.active : false,
        actor.sub,
        input.decisionReason.trim(),
      ],
    );
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId,
      action: "INSTITUTION_PRODUCT_UPDATED",
      entityType: "institution_product_activation",
      entityId: rows[0].id,
      detail: `${product.code}: eligible=${input.eligible}, active=${input.eligible ? input.active : false} (${input.decisionReason})`,
    });
    return {
      ...rows[0],
      productCode: product.code,
      productName: product.name,
    };
  }

  async listInstitutionUsers(actor: NgelpPrincipal, requestedInstitutionId?: string) {
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";
    if (!isGlobal && !actor.institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "User is not bound to an institution.",
      });
    }
    if (requestedInstitutionId && !isGlobal && requestedInstitutionId !== actor.institutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Cannot list users of another institution.",
      });
    }
    const filterInstId = requestedInstitutionId ?? (isGlobal ? null : actor.institutionId);
    const { rows } = await this.pool.query(
      `SELECT u.id, u.email, u.full_name, u.job_title, u.phone, u.status, u.role_code,
              u.email_verified, u.mfa_required, u.last_login_at, u.created_at,
              u.institution_id, i.legal_name AS institution_name, i.code AS institution_code,
              coalesce((
                SELECT json_agg(json_build_object('branchId', bm.branch_id, 'branchName', b.name, 'branchCode', b.code, 'branchRole', bm.branch_role))
                FROM branch_membership bm
                JOIN institution_branch b ON b.id = bm.branch_id
                WHERE bm.user_id = u.id AND bm.status = 'ACTIVE'
              ), '[]'::json) AS branches
       FROM platform_user u
       LEFT JOIN institution i ON i.id = u.institution_id
       WHERE $1::uuid IS NULL OR u.institution_id = $1
       ORDER BY u.created_at DESC
       LIMIT 200`,
      [filterInstId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async getInstitutionUser(actor: NgelpPrincipal, institutionId: string, userId: string) {
    const targetInst = this.resolveTargetInstitution(actor, institutionId, true);
    const { rows } = await this.pool.query(
      `SELECT u.id, u.email, u.full_name, u.job_title, u.phone, u.status, u.role_code,
              u.email_verified, u.mfa_required, u.last_login_at, u.created_at, u.institution_id
       FROM platform_user u
       WHERE u.id = $1 AND u.institution_id = $2
       LIMIT 1`,
      [userId, targetInst],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Institutional user not found." });
    }
    const auditHistory = await this.pool.query(
      `SELECT id, action, detail, authorization_outcome, created_at
       FROM audit_event
       WHERE actor_user_id = $1 OR entity_id = $1
       ORDER BY sequence_no DESC
       LIMIT 50`,
      [userId],
    );
    return { ...rows[0], activityHistory: auditHistory.rows };
  }

  async inviteInstitutionUser(
    actor: NgelpPrincipal,
    institutionId: string | undefined,
    input: InviteInstitutionUserDto,
  ) {
    const targetInstId = this.resolveTargetInstitution(actor, institutionId, false);
    const instRes = await this.pool.query<{
      id: string;
      tenant_id: string | null;
      institution_type: string;
      legal_name: string;
      status: string;
    }>("SELECT id, tenant_id, institution_type, legal_name, status FROM institution WHERE id = $1 LIMIT 1", [
      targetInstId,
    ]);
    const inst = instRes.rows[0];
    if (!inst) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Institution not found." });
    }
    if (inst.status !== "ACTIVE") {
      throw new ForbiddenException({
        code: "INSTITUTION_NOT_ACTIVE",
        detail: "Institution must be ACTIVE before inviting operational users.",
      });
    }
    const allowed = ALLOWED_ROLES_BY_INSTITUTION_TYPE[inst.institution_type] ?? new Set();
    if (!allowed.has(input.roleCode)) {
      throw new ForbiddenException({
        code: "ROLE_NOT_ALLOWED",
        detail: `Role ${input.roleCode} cannot be assigned within a ${inst.institution_type} institution.`,
      });
    }

    if (input.branchId) {
      const bCheck = await this.pool.query(
        "SELECT id FROM institution_branch WHERE id = $1 AND institution_id = $2 LIMIT 1",
        [input.branchId, inst.id],
      );
      if (!bCheck.rows[0]) {
        throw new BadRequestException({
          code: "INVALID_BRANCH",
          detail: "Branch does not belong to this institution.",
        });
      }
    }

    const email = input.email.trim().toLowerCase();
    const rawToken = randomBytes(24).toString("hex");
    const tokenHash = sha256Hex(rawToken);
    const ttlHours = Math.min(Math.max(input.expiresInHours ?? 72, 1), 168);

    const { rows } = await this.pool.query(
      `INSERT INTO user_invitation
         (institution_id, email, full_name, job_title, phone, role_code, branch_id,
          token_hash, status, invited_by_user_id, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'INVITED',$9, now() + ($10 || ' hours')::interval)
       RETURNING id, institution_id, email, full_name, job_title, phone, role_code, branch_id, status, expires_at, created_at`,
      [
        inst.id,
        email,
        input.fullName.trim(),
        input.jobTitle?.trim() || null,
        input.phone?.trim() || null,
        input.roleCode,
        input.branchId || null,
        tokenHash,
        actor.sub,
        String(ttlHours),
      ],
    );

    const appBase = this.config.get<string>("APP_BASE_URL") ?? "http://localhost:3000";
    await this.mailer.sendTransactionalEmail({
      to: email,
      subject: `NGELP Invitation — ${inst.legal_name}`,
      textBody: `You have been invited as ${input.roleCode} for ${inst.legal_name}. Activate at: ${appBase}/accept-invitation?token=${rawToken}`,
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: inst.id,
      tenantId: inst.tenant_id,
      action: "INSTITUTION_USER_INVITED",
      entityType: "user_invitation",
      entityId: rows[0].id,
      detail: `Invited ${email} as ${input.roleCode} in ${inst.legal_name}`,
      resultingState: "INVITED",
    });

    return {
      ...rows[0],
      ...(this.isProd() ? {} : { invitationToken: rawToken }),
    };
  }

  async listInvitations(actor: NgelpPrincipal, institutionId?: string) {
    const targetInstId = this.resolveTargetInstitution(actor, institutionId, true);
    const { rows } = await this.pool.query(
      `SELECT inv.id, inv.institution_id, inv.email, inv.full_name, inv.job_title, inv.phone,
              inv.role_code, inv.branch_id, inv.status, inv.expires_at, inv.accepted_at, inv.created_at,
              b.name AS branch_name
       FROM user_invitation inv
       LEFT JOIN institution_branch b ON b.id = inv.branch_id
       WHERE inv.institution_id = $1
       ORDER BY inv.created_at DESC
       LIMIT 100`,
      [targetInstId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async revokeInvitation(actor: NgelpPrincipal, institutionId: string | undefined, invId: string) {
    const targetInstId = this.resolveTargetInstitution(actor, institutionId, false);
    const { rows } = await this.pool.query(
      `UPDATE user_invitation
       SET status = 'REVOKED', updated_at = now()
       WHERE id = $1 AND institution_id = $2 AND status = 'INVITED'
       RETURNING id, email, status`,
      [invId, targetInstId],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Pending invitation not found." });
    }
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: targetInstId,
      action: "INSTITUTION_INVITATION_REVOKED",
      entityType: "user_invitation",
      entityId: invId,
      detail: `Revoked invitation for ${rows[0].email}`,
    });
    return rows[0];
  }

  async createInstitutionUser(
    actor: NgelpPrincipal,
    input: CreateInstitutionUserDto,
    institutionId?: string,
  ) {
    const targetInstId = this.resolveTargetInstitution(actor, institutionId, false);

    const instRes = await this.pool.query<{
      id: string;
      tenant_id: string | null;
      institution_type: string;
      legal_name: string;
      status: string;
    }>(
      "SELECT id, tenant_id, institution_type, legal_name, status FROM institution WHERE id = $1 LIMIT 1",
      [targetInstId],
    );
    const inst = instRes.rows[0];
    if (!inst) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Institution not found." });
    }
    if (inst.status !== "ACTIVE") {
      throw new ForbiddenException({
        code: "INSTITUTION_NOT_ACTIVE",
        detail: "Institution must be ACTIVE before creating users.",
      });
    }

    const allowed = ALLOWED_ROLES_BY_INSTITUTION_TYPE[inst.institution_type] ?? new Set();
    if (!allowed.has(input.roleCode)) {
      throw new ForbiddenException({
        code: "ROLE_NOT_ALLOWED",
        detail: `Role ${input.roleCode} cannot be assigned within a ${inst.institution_type} institution.`,
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const passwordHash = await hashPassword(input.password);
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO platform_user
           (email, password_hash, full_name, job_title, phone, status, role_code, institution_id, email_verified)
         VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7,TRUE)
         RETURNING id`,
        [
          input.email.trim().toLowerCase(),
          passwordHash,
          input.fullName.trim(),
          input.jobTitle?.trim() || null,
          input.phone?.trim() || null,
          input.roleCode,
          inst.id,
        ],
      );
      const userId = userRes.rows[0].id;

      const roleRes = await client.query<{ id: string }>(
        "SELECT id FROM role WHERE code = $1 LIMIT 1",
        [input.roleCode],
      );
      if (roleRes.rows[0]) {
        await client.query(
          `INSERT INTO institutional_membership
             (user_id, institution_id, tenant_id, role_id, status, is_primary, delegated_by)
           VALUES ($1,$2,$3,$4,'ACTIVE',TRUE,$5)
           ON CONFLICT DO NOTHING`,
          [userId, inst.id, inst.tenant_id, roleRes.rows[0].id, actor.sub],
        );
      }

      if (input.branchId) {
        const bCheck = await client.query(
          "SELECT id FROM institution_branch WHERE id = $1 AND institution_id = $2 LIMIT 1",
          [input.branchId, inst.id],
        );
        if (!bCheck.rows[0]) {
          throw new BadRequestException({
            code: "INVALID_BRANCH",
            detail: "Branch does not belong to this institution.",
          });
        }
        await client.query(
          `INSERT INTO branch_membership
             (user_id, branch_id, institution_id, branch_role, is_primary, status, assigned_by)
           VALUES ($1,$2,$3,'BRANCH_MEMBER',TRUE,'ACTIVE',$4)
           ON CONFLICT DO NOTHING`,
          [userId, input.branchId, inst.id, actor.sub],
        );
      }

      await this.audit.record(
        {
          actorEmail: actor.email,
          actorUserId: actor.sub,
          institutionId: inst.id,
          tenantId: inst.tenant_id,
          action: "INSTITUTION_USER_CREATED",
          entityType: "platform_user",
          entityId: userId,
          detail: `Created ${input.email} with role ${input.roleCode} in ${inst.legal_name}`,
        },
        client,
      );

      await client.query("COMMIT");
      return {
        id: userId,
        email: input.email.trim().toLowerCase(),
        fullName: input.fullName.trim(),
        roleCode: input.roleCode,
        status: "ACTIVE",
        institutionId: inst.id,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          code: "DUPLICATE_EMAIL",
          detail: "A user with this email already exists.",
        });
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async updateInstitutionUser(
    actor: NgelpPrincipal,
    targetUserId: string,
    patch: UpdateInstitutionUserDto,
    expectedInstitutionId?: string,
  ) {
    const isOperator = actor.role === "PLATFORM_OPERATOR";
    const { rows } = await this.pool.query<{
      id: string;
      email: string;
      institution_id: string | null;
      tenant_id: string | null;
      status: string;
      role_code: string;
      institution_type: string | null;
    }>(
      `SELECT u.id, u.email, u.institution_id, i.tenant_id, u.status, u.role_code, i.institution_type
       FROM platform_user u
       LEFT JOIN institution i ON i.id = u.institution_id
       WHERE u.id = $1
       LIMIT 1`,
      [targetUserId],
    );
    const target = rows[0];
    if (!target) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "User not found." });
    }
    if (expectedInstitutionId && target.institution_id !== expectedInstitutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "User does not belong to the specified institution.",
      });
    }
    if (!isOperator && target.institution_id !== actor.institutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Cannot manage users belonging to another institution.",
      });
    }
    if (patch.roleCode) {
      if (targetUserId === actor.sub) {
        throw new ForbiddenException({
          code: "SELF_PRIVILEGE_ESCALATION_DENIED",
          detail: "Administrators cannot elevate or modify their own role.",
        });
      }
      const allowed = ALLOWED_ROLES_BY_INSTITUTION_TYPE[target.institution_type ?? ""] ?? new Set();
      if (!allowed.has(patch.roleCode)) {
        throw new ForbiddenException({
          code: "ROLE_NOT_ALLOWED",
          detail: `Role ${patch.roleCode} is not permitted for this institution type.`,
        });
      }
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE platform_user
         SET status = COALESCE($2, status),
             role_code = COALESCE($3, role_code),
             job_title = COALESCE($4, job_title),
             phone = COALESCE($5, phone),
             updated_at = now()
         WHERE id = $1`,
        [
          targetUserId,
          patch.status ?? null,
          patch.roleCode ?? null,
          patch.jobTitle ?? null,
          patch.phone ?? null,
        ],
      );

      if (patch.roleCode && target.institution_id) {
        const roleRes = await client.query<{ id: string }>(
          "SELECT id FROM role WHERE code = $1 LIMIT 1",
          [patch.roleCode],
        );
        if (roleRes.rows[0]) {
          await client.query(
            `UPDATE institutional_membership SET status = 'INACTIVE', updated_at = now()
             WHERE user_id = $1 AND institution_id = $2`,
            [targetUserId, target.institution_id],
          );
          await client.query(
            `INSERT INTO institutional_membership
               (user_id, institution_id, tenant_id, role_id, status, is_primary, delegated_by)
             VALUES ($1,$2,$3,$4,'ACTIVE',TRUE,$5)
             ON CONFLICT (user_id, institution_id, role_id) DO UPDATE SET status = 'ACTIVE', updated_at = now()`,
            [targetUserId, target.institution_id, target.tenant_id, roleRes.rows[0].id, actor.sub],
          );
        }
      }

      if (patch.status === "SUSPENDED" || patch.status === "REVOKED") {
        await client.query(
          "UPDATE user_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
          [targetUserId],
        );
      }

      await this.audit.record(
        {
          actorEmail: actor.email,
          actorUserId: actor.sub,
          institutionId: target.institution_id,
          tenantId: target.tenant_id,
          action: "INSTITUTION_USER_UPDATED",
          entityType: "platform_user",
          entityId: targetUserId,
          detail: `Updated ${target.email}: status=${patch.status ?? target.status}, role=${patch.roleCode ?? target.role_code}`,
          previousState: target.status,
          resultingState: patch.status ?? target.status,
        },
        client,
      );

      await client.query("COMMIT");
      return {
        acknowledged: true,
        id: targetUserId,
        status: patch.status ?? target.status,
        roleCode: patch.roleCode ?? target.role_code,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listRolesForInstitution(actor: NgelpPrincipal, institutionId: string) {
    const targetId = this.resolveTargetInstitution(actor, institutionId, true);
    const { rows } = await this.pool.query<{ institution_type: string }>(
      "SELECT institution_type FROM institution WHERE id = $1 LIMIT 1",
      [targetId],
    );
    const instType = rows[0]?.institution_type ?? "ISSUER";
    const allowed = ALLOWED_ROLES_BY_INSTITUTION_TYPE[instType] ?? new Set();
    return {
      content: Object.entries(ROLE_DEFINITIONS)
        .filter(([code]) => allowed.has(code))
        .map(([code, def]) => ({
          code,
          name: def.name,
          description: def.description,
          scopeType: def.scopeType,
          isPrivileged: def.isPrivileged,
          permissions: def.permissions,
        })),
    };
  }

  async listPermissionsCatalog(actor: NgelpPrincipal, institutionId: string) {
    this.resolveTargetInstitution(actor, institutionId, true);
    const { rows } = await this.pool.query(
      "SELECT id, code, module, action, description FROM permission ORDER BY module, code",
    );
    return { content: rows, totalElements: rows.length };
  }

  async listBranches(actor: NgelpPrincipal, requestedInstitutionId?: string) {
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";
    if (requestedInstitutionId && !isGlobal && requestedInstitutionId !== actor.institutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Cannot list branches of another institution.",
      });
    }
    const targetInstId = requestedInstitutionId ?? (isGlobal ? null : actor.institutionId);
    const { rows } = await this.pool.query(
      `SELECT b.*, i.legal_name AS institution_name,
              coalesce((SELECT count(*)::int FROM branch_membership bm WHERE bm.branch_id = b.id AND bm.status = 'ACTIVE'), 0) AS member_count
       FROM institution_branch b
       JOIN institution i ON i.id = b.institution_id
       WHERE $1::uuid IS NULL OR b.institution_id = $1
       ORDER BY b.name ASC`,
      [targetInstId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async createBranch(
    actor: NgelpPrincipal,
    input: CreateBranchDto,
    requestedInstitutionId?: string,
  ) {
    const targetInstId = this.resolveTargetInstitution(actor, requestedInstitutionId, false);
    const { rows } = await this.pool.query(
      `INSERT INTO institution_branch (institution_id, code, name, city, region, status)
       VALUES ($1,$2,$3,$4,$5,'ACTIVE')
       RETURNING *`,
      [
        targetInstId,
        input.code.trim().toUpperCase(),
        input.name.trim(),
        input.city?.trim() || null,
        input.region?.trim() || null,
      ],
    );
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: targetInstId,
      action: "BRANCH_CREATED",
      entityType: "institution_branch",
      entityId: rows[0].id,
      detail: `Created branch ${rows[0].code} (${rows[0].name})`,
    });
    return rows[0];
  }

  async getBranch(actor: NgelpPrincipal, branchId: string) {
    const branch = await this.loadOwnedBranch(actor, branchId, true);
    const [members, stats] = await Promise.all([
      this.listBranchMembers(actor, branchId),
      this.pool.query<{ total_apps: number; active_apps: number }>(
        `SELECT count(*)::int AS total_apps,
                count(*) FILTER (WHERE status NOT IN ('REGISTERED','DELIVERED_TO_BENEFICIARY','ISSUED','ISSUER_REJECTED','REJECTED','WITHDRAWN','CLOSED'))::int AS active_apps
         FROM guarantee_application
         WHERE branch_id = $1 OR (issuer_institution_id = $2 AND branch = $3)`,
        [branch.id, branch.institution_id, branch.name],
      ),
    ]);
    return {
      ...branch,
      members: members.content,
      stats: stats.rows[0] ?? { total_apps: 0, active_apps: 0 },
    };
  }

  async updateBranch(actor: NgelpPrincipal, branchId: string, input: UpdateBranchDto) {
    const branch = await this.loadOwnedBranch(actor, branchId, false);
    const { rows } = await this.pool.query(
      `UPDATE institution_branch
       SET name = COALESCE($2, name),
           city = COALESCE($3, city),
           region = COALESCE($4, region),
           status = COALESCE($5, status),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        branch.id,
        input.name?.trim() ?? null,
        input.city?.trim() ?? null,
        input.region?.trim() ?? null,
        input.status ?? null,
      ],
    );
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: branch.institution_id,
      action: "BRANCH_UPDATED",
      entityType: "institution_branch",
      entityId: branch.id,
      detail: `Updated branch ${branch.code}`,
    });
    return rows[0];
  }

  async listBranchMembers(actor: NgelpPrincipal, branchId: string) {
    await this.loadOwnedBranch(actor, branchId, true);
    const { rows } = await this.pool.query(
      `SELECT bm.id, bm.user_id, bm.branch_id, bm.branch_role, bm.is_primary, bm.status, bm.created_at,
              u.email, u.full_name, u.role_code, u.job_title, u.status AS user_status
       FROM branch_membership bm
       JOIN platform_user u ON u.id = bm.user_id
       WHERE bm.branch_id = $1 AND bm.status = 'ACTIVE'
       ORDER BY u.full_name ASC`,
      [branchId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async assignBranchMember(
    actor: NgelpPrincipal,
    branchId: string,
    input: AssignBranchMemberDto,
  ) {
    const branch = await this.loadOwnedBranch(actor, branchId, false);
    const uRes = await this.pool.query<{ id: string; institution_id: string | null; email: string }>(
      "SELECT id, institution_id, email FROM platform_user WHERE id = $1 LIMIT 1",
      [input.userId],
    );
    if (!uRes.rows[0] || uRes.rows[0].institution_id !== branch.institution_id) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "User does not belong to this branch's institution.",
      });
    }
    const { rows } = await this.pool.query(
      `INSERT INTO branch_membership
         (user_id, branch_id, institution_id, branch_role, is_primary, status, assigned_by)
       VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6)
       ON CONFLICT (user_id, branch_id) DO UPDATE SET
         branch_role = EXCLUDED.branch_role,
         is_primary = EXCLUDED.is_primary,
         status = 'ACTIVE',
         assigned_by = EXCLUDED.assigned_by,
         updated_at = now()
       RETURNING *`,
      [
        input.userId,
        branch.id,
        branch.institution_id,
        input.branchRole ?? "BRANCH_MEMBER",
        Boolean(input.isPrimary),
        actor.sub,
      ],
    );
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: branch.institution_id,
      action: "BRANCH_MEMBER_ASSIGNED",
      entityType: "branch_membership",
      entityId: rows[0].id,
      detail: `Assigned ${uRes.rows[0].email} to branch ${branch.code} as ${rows[0].branch_role}`,
    });
    return rows[0];
  }

  async removeBranchMember(actor: NgelpPrincipal, branchId: string, userId: string) {
    const branch = await this.loadOwnedBranch(actor, branchId, false);
    await this.pool.query(
      `UPDATE branch_membership SET status = 'REMOVED', updated_at = now()
       WHERE branch_id = $1 AND user_id = $2`,
      [branch.id, userId],
    );
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: branch.institution_id,
      action: "BRANCH_MEMBER_REMOVED",
      entityType: "institution_branch",
      entityId: branch.id,
      detail: `Removed user ${userId} from branch ${branch.code}`,
    });
    return { acknowledged: true };
  }

  private async loadOwnedBranch(
    actor: NgelpPrincipal,
    branchId: string,
    allowGlobalRead: boolean,
  ) {
    const { rows } = await this.pool.query<{
      id: string;
      institution_id: string;
      code: string;
      name: string;
      city: string | null;
      region: string | null;
      status: string;
    }>("SELECT * FROM institution_branch WHERE id = $1 LIMIT 1", [branchId]);
    const branch = rows[0];
    if (!branch) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Branch not found." });
    }
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";
    if (allowGlobalRead && isGlobal) return branch;
    if (branch.institution_id !== actor.institutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Cannot access or modify a branch belonging to another institution.",
      });
    }
    return branch;
  }

  async listDelegations(actor: NgelpPrincipal, requestedInstitutionId?: string) {
    const targetInstId = this.resolveTargetInstitution(actor, requestedInstitutionId, true);
    const { rows } = await this.pool.query(
      `SELECT d.*,
              du.full_name AS delegator_name, du.email AS delegator_email,
              eu.full_name AS delegate_name, eu.email AS delegate_email,
              b.name AS branch_name
       FROM user_delegation d
       JOIN platform_user du ON du.id = d.delegator_user_id
       JOIN platform_user eu ON eu.id = d.delegate_user_id
       LEFT JOIN institution_branch b ON b.id = d.branch_id
       WHERE d.institution_id = $1
       ORDER BY d.created_at DESC`,
      [targetInstId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async createDelegation(
    actor: NgelpPrincipal,
    requestedInstitutionId: string | undefined,
    input: CreateDelegationDto,
  ) {
    const targetInstId = this.resolveTargetInstitution(actor, requestedInstitutionId, false);
    if (new Date(input.validTo) <= new Date(input.validFrom)) {
      throw new BadRequestException({
        code: "INVALID_DELEGATION_DATES",
        detail: "Delegation validTo must be later than validFrom.",
      });
    }
    const delegateRes = await this.pool.query<{
      id: string;
      institution_id: string | null;
      status: string;
      email: string;
    }>(
      "SELECT id, institution_id, status, email FROM platform_user WHERE id = $1 LIMIT 1",
      [input.delegateUserId],
    );
    const delegate = delegateRes.rows[0];
    if (!delegate || delegate.institution_id !== targetInstId || delegate.status !== "ACTIVE") {
      throw new ForbiddenException({
        code: "INVALID_DELEGATE",
        detail: "Delegate must be an active user within the same institution.",
      });
    }

    const { rows } = await this.pool.query(
      `INSERT INTO user_delegation
         (institution_id, delegator_user_id, delegate_user_id, role_code, branch_id,
          max_amount, currency, valid_from, valid_to, status, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ACTIVE',$10,$11)
       RETURNING *`,
      [
        targetInstId,
        actor.sub,
        input.delegateUserId,
        input.roleCode,
        input.branchId || null,
        input.maxAmount ?? null,
        input.currency?.toUpperCase() || "ETB",
        input.validFrom,
        input.validTo,
        input.reason.trim(),
        actor.sub,
      ],
    );

    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: targetInstId,
      action: "DELEGATION_CREATED",
      entityType: "user_delegation",
      entityId: rows[0].id,
      detail: `Delegated ${input.roleCode} (max ${input.maxAmount ?? "unlimited"} ${rows[0].currency}) to ${delegate.email}`,
    });
    return rows[0];
  }

  async revokeDelegation(
    actor: NgelpPrincipal,
    requestedInstitutionId: string | undefined,
    delegationId: string,
  ) {
    const targetInstId = this.resolveTargetInstitution(actor, requestedInstitutionId, false);
    const { rows } = await this.pool.query(
      `UPDATE user_delegation
       SET status = 'REVOKED', revoked_by = $3, revoked_at = now(), updated_at = now()
       WHERE id = $1 AND institution_id = $2 AND status = 'ACTIVE'
       RETURNING *`,
      [delegationId, targetInstId, actor.sub],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Active delegation not found." });
    }
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: targetInstId,
      action: "DELEGATION_REVOKED",
      entityType: "user_delegation",
      entityId: delegationId,
      detail: `Revoked delegation ${delegationId}`,
    });
    return rows[0];
  }

  async listApprovalMatrices(actor: NgelpPrincipal, requestedInstitutionId?: string) {
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";
    const filterInst = requestedInstitutionId ?? (isGlobal ? null : actor.institutionId);
    if (requestedInstitutionId && !isGlobal && requestedInstitutionId !== actor.institutionId) {
      throw new ForbiddenException({ code: "CROSS_TENANT_DENIED", detail: "Cross-tenant access denied." });
    }
    const { rows } = await this.pool.query(
      `SELECT m.*, i.legal_name AS institution_name
       FROM approval_matrix m
       JOIN institution i ON i.id = m.institution_id
       WHERE $1::uuid IS NULL OR m.institution_id = $1
       ORDER BY m.min_amount ASC, m.version_no DESC`,
      [filterInst],
    );
    return { content: rows, totalElements: rows.length };
  }

  async createApprovalMatrix(
    actor: NgelpPrincipal,
    input: CreateApprovalMatrixDto,
    requestedInstitutionId?: string,
  ) {
    const targetInstId = this.resolveTargetInstitution(actor, requestedInstitutionId, false);
    const prevVer = await this.pool.query<{ max_ver: number }>(
      `SELECT coalesce(max(version_no), 0)::int AS max_ver FROM approval_matrix WHERE institution_id = $1 AND guarantee_type = $2`,
      [targetInstId, input.guaranteeType || "ALL"],
    );
    const nextVersion = (prevVer.rows[0]?.max_ver ?? 0) + 1;
    const { rows } = await this.pool.query(
      `INSERT INTO approval_matrix
         (institution_id, name, guarantee_type, min_amount, max_amount, currency,
          required_stages, require_mfa, sla_hours, version_no, approved_by_user_id, approved_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())
       RETURNING *`,
      [
        targetInstId,
        input.name.trim(),
        input.guaranteeType || "ALL",
        input.minAmount,
        input.maxAmount ?? null,
        input.currency?.toUpperCase() || "ETB",
        input.requiredStages || "MAKER,CHECKER,APPROVER,SIGNATORY",
        input.requireMfa ?? true,
        input.slaHours ?? 24,
        nextVersion,
        actor.sub,
      ],
    );
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: targetInstId,
      action: "APPROVAL_MATRIX_VERSION_CREATED",
      entityType: "approval_matrix",
      entityId: rows[0].id,
      detail: `Created approval matrix '${rows[0].name}' v${nextVersion}`,
    });
    return rows[0];
  }

  async listSlaRules(actor: NgelpPrincipal, requestedInstitutionId?: string) {
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";
    const filterInst = requestedInstitutionId ?? (isGlobal ? null : actor.institutionId);
    const { rows } = await this.pool.query(
      `SELECT s.*, i.legal_name AS institution_name
       FROM sla_rule s
       JOIN institution i ON i.id = s.institution_id
       WHERE $1::uuid IS NULL OR s.institution_id = $1
       ORDER BY s.process_type, s.stage`,
      [filterInst],
    );
    return { content: rows, totalElements: rows.length };
  }

  async createSlaRule(
    actor: NgelpPrincipal,
    input: CreateSlaRuleDto,
    requestedInstitutionId?: string,
  ) {
    const targetInstId = this.resolveTargetInstitution(actor, requestedInstitutionId, false);
    const { rows } = await this.pool.query(
      `INSERT INTO sla_rule
         (institution_id, process_type, stage, target_hours, warning_hours, escalation_role)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING *`,
      [
        targetInstId,
        input.processType.trim(),
        input.stage.trim(),
        input.targetHours,
        input.warningHours ?? 4,
        input.escalationRole?.trim() || "INSTITUTION_ADMIN",
      ],
    );
    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: targetInstId,
      action: "SLA_RULE_CREATED",
      entityType: "sla_rule",
      entityId: rows[0].id,
      detail: `${rows[0].process_type}/${rows[0].stage}: target ${rows[0].target_hours}h`,
    });
    return rows[0];
  }

  private isProd(): boolean {
    return this.config.get<string>("NODE_ENV") === "production";
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}
