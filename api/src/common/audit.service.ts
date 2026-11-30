import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { PG_POOL } from "../database";

export interface AuditRecordInput {
  actorEmail?: string | null;
  actorUserId?: string | null;
  institutionId?: string | null;
  tenantId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  detail?: string | null;
  correlationId?: string | null;
  previousState?: string | null;
  resultingState?: string | null;
  authorizationOutcome?: "ALLOWED" | "DENIED";
  ruleVersion?: string | null;
}

@Injectable()
export class AuditService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async record(input: AuditRecordInput, client?: PoolClient): Promise<void> {
    const db = client ?? this.pool;
    const prevRes = await db.query<{ event_hash: string | null }>(
      "SELECT event_hash FROM audit_event ORDER BY sequence_no DESC LIMIT 1",
    );
    const prevHash = prevRes.rows[0]?.event_hash ?? "GENESIS";
    const ts = new Date().toISOString();
    const canonical = [
      prevHash,
      input.actorEmail ?? "system",
      input.action,
      input.entityType ?? "",
      input.entityId ?? "",
      input.previousState ?? "",
      input.resultingState ?? "",
      input.authorizationOutcome ?? "ALLOWED",
      ts,
    ].join("|");
    const eventHash = createHash("sha256").update(canonical).digest("hex");

    await db.query(
      `INSERT INTO audit_event
         (actor_email, actor_user_id, institution_id, tenant_id, action, entity_type, entity_id,
          detail, correlation_id, previous_state, resulting_state, authorization_outcome,
          rule_version, prev_hash, event_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        input.actorEmail ?? null,
        input.actorUserId ?? null,
        input.institutionId ?? null,
        input.tenantId ?? null,
        input.action,
        input.entityType ?? null,
        input.entityId ?? null,
        input.detail ? input.detail.slice(0, 1000) : null,
        input.correlationId ?? null,
        input.previousState ?? null,
        input.resultingState ?? null,
        input.authorizationOutcome ?? "ALLOWED",
        input.ruleVersion ?? null,
        prevHash,
        eventHash,
      ],
    );
  }

  async verifyIntegrity(): Promise<{
    intact: boolean;
    totalEvents: number;
    checkedEvents: number;
    firstInvalidSequence: number | null;
    status: string;
  }> {
    const { rows } = await this.pool.query<{
      sequence_no: string;
      prev_hash: string | null;
      event_hash: string | null;
    }>(
      "SELECT sequence_no::text, prev_hash, event_hash FROM audit_event ORDER BY sequence_no ASC",
    );

    let expectedPrev = "GENESIS";
    let checked = 0;
    for (const row of rows) {
      if (row.event_hash) {
        if (checked > 0 && row.prev_hash && row.prev_hash !== expectedPrev) {
          return {
            intact: false,
            totalEvents: rows.length,
            checkedEvents: checked,
            firstInvalidSequence: Number(row.sequence_no),
            status: "CHAIN_MISMATCH",
          };
        }
        expectedPrev = row.event_hash;
        checked += 1;
      }
    }
    return {
      intact: true,
      totalEvents: rows.length,
      checkedEvents: checked,
      firstInvalidSequence: null,
      status: "VERIFIED_APPEND_ONLY",
    };
  }
}
