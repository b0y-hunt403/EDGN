import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { hashPassword } from "../auth/password.util";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { PG_POOL } from "../database";

export const ADAPTER_CATALOG = [
  "BANK_CORE",
  "INSURANCE",
  "GUARANTEE_FUND",
  "EGP",
  "REGULATOR",
  "IDENTITY",
  "DIGITAL_SIGNATURE",
  "PAYMENT",
] as const;

@Injectable()
export class IntegrationsService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
  ) {}

  async listConfigs(user: NgelpPrincipal) {
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT ic.*, i.legal_name AS institution_name
       FROM integration_config ic
       LEFT JOIN institution i ON i.id = ic.institution_id
       WHERE $1::boolean OR ic.institution_id = $2 OR ic.institution_id IS NULL
       ORDER BY ic.adapter_type, ic.provider_name`,
      [isGlobal, user.institutionId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async upsertConfig(
    user: NgelpPrincipal,
    input: {
      institutionId?: string;
      adapterType: string;
      providerName: string;
      mode: "NOT_CONFIGURED" | "SANDBOX" | "PRODUCTION";
      endpointUrl?: string;
      authType?: string;
      timeoutMs?: number;
      retryMax?: number;
    },
  ) {
    const targetInstitutionId =
      user.role === "PLATFORM_OPERATOR"
        ? input.institutionId ?? null
        : user.institutionId;

    if (input.mode !== "NOT_CONFIGURED" && !input.endpointUrl?.trim()) {
      throw new BadRequestException({
        code: "ENDPOINT_REQUIRED",
        detail: "Provide a valid endpoint URL for SANDBOX or PRODUCTION mode.",
      });
    }

    const status = input.mode === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : input.mode;
    const { rows } = await this.pool.query(
      `INSERT INTO integration_config
         (institution_id, adapter_type, provider_name, mode, endpoint_url, auth_type, timeout_ms, retry_max, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        targetInstitutionId,
        input.adapterType,
        input.providerName.trim(),
        input.mode,
        input.endpointUrl?.trim() || null,
        input.authType || "OAUTH2_CLIENT_CREDENTIALS",
        input.timeoutMs ?? 10000,
        input.retryMax ?? 3,
        status,
      ],
    );

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: targetInstitutionId,
      action: "INTEGRATION_CONFIG_SAVED",
      entityType: "integration_config",
      entityId: rows[0].id,
      detail: `${input.adapterType}:${input.providerName} (${input.mode})`,
    });

    return rows[0];
  }

  async healthCheck(user: NgelpPrincipal, configId: string, correlationId?: string) {
    const { rows } = await this.pool.query(
      "SELECT * FROM integration_config WHERE id = $1 LIMIT 1",
      [configId],
    );
    const cfg = rows[0];
    if (!cfg) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Integration config not found." });
    }
    if (
      user.role !== "PLATFORM_OPERATOR" &&
      user.role !== "REGULATOR" &&
      cfg.institution_id &&
      cfg.institution_id !== user.institutionId
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "Cannot probe integration outside your institution.",
      });
    }

    const cid = correlationId || randomUUID();
    if (cfg.mode === "NOT_CONFIGURED" || !cfg.endpoint_url) {
      await this.pool.query(
        `UPDATE integration_config
         SET status = 'NOT_CONFIGURED', last_health_check_at = now(), last_error = 'No external credentials or endpoint configured', updated_at = now()
         WHERE id = $1`,
        [cfg.id],
      );
      await this.pool.query(
        `INSERT INTO integration_event
           (integration_config_id, institution_id, direction, event_type, correlation_id, status, error_code, response_summary)
         VALUES ($1,$2,'OUTBOUND','HEALTH_CHECK',$3,'NOT_CONFIGURED','NOT_CONFIGURED',$4::jsonb)`,
        [
          cfg.id,
          cfg.institution_id,
          cid,
          JSON.stringify({ message: "External endpoint/credentials not configured; no fake approval generated." }),
        ],
      );
      return {
        id: cfg.id,
        status: "NOT_CONFIGURED",
        mode: cfg.mode,
        correlationId: cid,
        message: "External endpoint and credentials are not configured.",
      };
    }

    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(cfg.timeout_ms || 5000, 10000));
    try {
      const response = await fetch(cfg.endpoint_url, {
        method: "GET",
        signal: controller.signal,
        headers: { "X-Correlation-ID": cid },
      });
      const latencyMs = Date.now() - start;
      const nextStatus = response.ok ? cfg.mode : "DEGRADED";

      await this.pool.query(
        `UPDATE integration_config
         SET status = $2, last_health_check_at = now(), last_error = $3, updated_at = now()
         WHERE id = $1`,
        [cfg.id, nextStatus, response.ok ? null : `HTTP ${response.status}`],
      );
      await this.pool.query(
        `INSERT INTO integration_event
           (integration_config_id, institution_id, direction, event_type, correlation_id, status, http_status, latency_ms)
         VALUES ($1,$2,'OUTBOUND','HEALTH_CHECK',$3,$4,$5,$6)`,
        [
          cfg.id,
          cfg.institution_id,
          cid,
          response.ok ? "DELIVERED" : "FAILED",
          response.status,
          latencyMs,
        ],
      );
      return {
        id: cfg.id,
        status: nextStatus,
        httpStatus: response.status,
        latencyMs,
        correlationId: cid,
      };
    } catch (error) {
      const latencyMs = Date.now() - start;
      const msg = error instanceof Error ? error.message : "Timeout or network failure";
      await this.pool.query(
        `UPDATE integration_config
         SET status = 'UNAVAILABLE', last_health_check_at = now(), last_error = $2, updated_at = now()
         WHERE id = $1`,
        [cfg.id, msg.slice(0, 480)],
      );
      await this.pool.query(
        `INSERT INTO integration_event
           (integration_config_id, institution_id, direction, event_type, correlation_id, status, latency_ms, error_code, response_summary)
         VALUES ($1,$2,'OUTBOUND','HEALTH_CHECK',$3,'FAILED',$4,'UNREACHABLE',$5::jsonb)`,
        [cfg.id, cfg.institution_id, cid, latencyMs, JSON.stringify({ error: msg })],
      );
      return {
        id: cfg.id,
        status: "UNAVAILABLE",
        latencyMs,
        correlationId: cid,
        error: msg,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async listEvents(user: NgelpPrincipal) {
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT ie.*, ic.adapter_type, ic.provider_name
       FROM integration_event ie
       LEFT JOIN integration_config ic ON ic.id = ie.integration_config_id
       WHERE $1::boolean OR ie.institution_id = $2
       ORDER BY ie.created_at DESC
       LIMIT 100`,
      [isGlobal, user.institutionId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async listReconciliations(user: NgelpPrincipal) {
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT r.*, g.reference AS guarantee_reference, i.legal_name AS institution_name
       FROM reconciliation_record r
       LEFT JOIN guarantee g ON g.id = r.guarantee_id
       LEFT JOIN institution i ON i.id = r.institution_id
       WHERE $1::boolean OR r.institution_id = $2
       ORDER BY r.created_at DESC
       LIMIT 100`,
      [isGlobal, user.institutionId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async runReconciliation(user: NgelpPrincipal, guaranteeId?: string) {
    const isGlobal = user.role === "PLATFORM_OPERATOR";
    const { rows: guarantees } = await this.pool.query(
      `SELECT id, reference, issuer_institution_id, issuer_confirmation_ref, status, amount
       FROM guarantee
       WHERE ($1::uuid IS NULL OR id = $1::uuid)
         AND ($2::boolean OR issuer_institution_id = $3)
         AND issuer_institution_id IS NOT NULL
       ORDER BY created_at DESC
       LIMIT 25`,
      [guaranteeId ?? null, isGlobal, user.institutionId],
    );

    const created: unknown[] = [];
    for (const g of guarantees) {
      const ref = `REC-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
      const hasExternalRef = Boolean(g.issuer_confirmation_ref);
      const mismatchType = hasExternalRef ? "MATCHED" : "MISSING_EXTERNAL";
      const resolutionStatus = hasExternalRef ? "MATCHED" : "OPEN";

      const { rows } = await this.pool.query(
        `INSERT INTO reconciliation_record
           (reference, institution_id, guarantee_id, external_reference, edgn_status, external_status,
            edgn_amount, external_amount, mismatch_type, resolution_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING *`,
        [
          ref,
          g.issuer_institution_id,
          g.id,
          g.issuer_confirmation_ref ?? null,
          g.status,
          hasExternalRef ? g.status : "UNCONFIRMED",
          g.amount,
          hasExternalRef ? g.amount : null,
          mismatchType,
          resolutionStatus,
        ],
      );
      created.push(rows[0]);
    }
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "RECONCILIATION_EXECUTED",
      entityType: "reconciliation_record",
      detail: `Checked ${created.length} guarantees`,
    });
    return { content: created, totalElements: created.length };
  }

  async resolveReconciliation(user: NgelpPrincipal, id: string, note: string) {
    const { rows } = await this.pool.query(
      `UPDATE reconciliation_record
       SET resolution_status = 'RESOLVED',
           resolution_note = $2,
           resolved_by_user_id = $3,
           resolved_at = now(),
           updated_at = now()
       WHERE id = $1
         AND ($4::boolean OR institution_id = $5)
       RETURNING *`,
      [id, note.trim(), user.sub, user.role === "PLATFORM_OPERATOR", user.institutionId],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Reconciliation record not found." });
    }
    return rows[0];
  }

  async listApiClients(user: NgelpPrincipal) {
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT c.id, c.institution_id, c.client_id, c.name, c.scopes, c.status, c.rate_limit_rpm, c.last_used_at, c.created_at,
              i.legal_name AS institution_name
       FROM service_api_client c
       JOIN institution i ON i.id = c.institution_id
       WHERE $1::boolean OR c.institution_id = $2
       ORDER BY c.created_at DESC`,
      [isGlobal, user.institutionId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async createApiClient(
    user: NgelpPrincipal,
    input: { institutionId?: string; name: string; scopes: string[]; rateLimitRpm?: number },
  ) {
    const targetInstId =
      user.role === "PLATFORM_OPERATOR"
        ? input.institutionId ?? user.institutionId
        : user.institutionId;
    if (!targetInstId) {
      throw new BadRequestException({
        code: "INSTITUTION_REQUIRED",
        detail: "Institution ID is required for API client registration.",
      });
    }
    const clientId = `ngelp_${randomBytes(6).toString("hex")}`;
    const rawSecret = `sec_${randomBytes(24).toString("hex")}`;
    const secretHash = await hashPassword(rawSecret);

    const { rows } = await this.pool.query(
      `INSERT INTO service_api_client
         (institution_id, client_id, client_secret_hash, name, scopes, status, rate_limit_rpm)
       VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6)
       RETURNING id, institution_id, client_id, name, scopes, status, rate_limit_rpm, created_at`,
      [
        targetInstId,
        clientId,
        secretHash,
        input.name.trim(),
        input.scopes.length ? input.scopes : ["guarantee:verify"],
        input.rateLimitRpm ?? 120,
      ],
    );

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: targetInstId,
      action: "SERVICE_API_CLIENT_CREATED",
      entityType: "service_api_client",
      entityId: rows[0].id,
      detail: `Created service client ${clientId}`,
    });

    return { ...rows[0], clientSecret: rawSecret };
  }

  async revokeApiClient(user: NgelpPrincipal, id: string) {
    const isOperator = user.role === "PLATFORM_OPERATOR";
    const { rows } = await this.pool.query(
      `UPDATE service_api_client
       SET status = 'REVOKED', updated_at = now()
       WHERE id = $1 AND ($2::boolean OR institution_id = $3)
       RETURNING id, client_id, status`,
      [id, isOperator, user.institutionId],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "API client not found." });
    }
    return rows[0];
  }
}
