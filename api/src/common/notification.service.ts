import { Inject, Injectable } from "@nestjs/common";
import type { Pool, PoolClient } from "pg";
import { PG_POOL } from "../database";

export interface CreateNotificationInput {
  userId?: string | null;
  institutionId?: string | null;
  category: "workflow" | "security" | "expiry" | "integration";
  title: string;
  message: string;
  href?: string | null;
  entityType?: string | null;
  entityId?: string | null;
}

@Injectable()
export class NotificationService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async emit(input: CreateNotificationInput, client?: PoolClient): Promise<void> {
    const db = client ?? this.pool;
    await db.query(
      `INSERT INTO notification
         (user_id, institution_id, category, title, message, href, entity_type, entity_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        input.userId ?? null,
        input.institutionId ?? null,
        input.category,
        input.title.slice(0, 200),
        input.message.slice(0, 1000),
        input.href ?? null,
        input.entityType ?? null,
        input.entityId ?? null,
      ],
    );
  }

  async emitForInstitution(
    institutionId: string | null | undefined,
    payload: Omit<CreateNotificationInput, "institutionId" | "userId">,
    client?: PoolClient,
  ): Promise<void> {
    if (!institutionId) return;
    await this.emit({ ...payload, institutionId }, client);
  }

  async listForUser(userId: string, institutionId: string | null, roleCode: string) {
    const isGlobal = roleCode === "PLATFORM_OPERATOR" || roleCode === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT id, user_id, institution_id, category, title, message, href,
              entity_type, entity_id, is_read, read_at, created_at
       FROM notification
       WHERE user_id = $1
          OR (user_id IS NULL AND institution_id = $2)
          OR ($3::boolean AND user_id IS NULL AND institution_id IS NULL)
       ORDER BY created_at DESC
       LIMIT 100`,
      [userId, institutionId, isGlobal],
    );
    return {
      content: rows.map((r) => ({
        id: r.id,
        category: r.category,
        title: r.title,
        message: r.message,
        href: r.href || "/applicant",
        entityType: r.entity_type,
        entityId: r.entity_id,
        read: Boolean(r.is_read),
        readAt: r.read_at,
        createdAt: r.created_at,
      })),
      unreadCount: rows.filter((r) => !r.is_read).length,
    };
  }

  async markRead(id: string, userId: string, institutionId: string | null) {
    const { rows } = await this.pool.query(
      `UPDATE notification
       SET is_read = TRUE, read_at = now()
       WHERE id = $1
         AND (user_id = $2 OR (user_id IS NULL AND institution_id = $3))
       RETURNING id, is_read, read_at`,
      [id, userId, institutionId],
    );
    return rows[0] ?? { id, is_read: true };
  }

  async markAllRead(userId: string, institutionId: string | null) {
    await this.pool.query(
      `UPDATE notification
       SET is_read = TRUE, read_at = now()
       WHERE is_read = FALSE
         AND (user_id = $1 OR (user_id IS NULL AND institution_id = $2))`,
      [userId, institutionId],
    );
    return { acknowledged: true };
  }
}
