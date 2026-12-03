import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Pool, PoolClient } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import {
  AssignSupportTicketDto,
  CreateSupportTicketDto,
  SupportAccessGrantDto,
  SupportCommentDto,
  SupportTicketQueryDto,
  TransitionSupportTicketDto,
  UnlockAccountSupportDto,
} from "./support.dto";
import {
  assertSupportTransition,
  deriveSupportPriority,
} from "./support-state";

const SUPPORT_MANAGERS = new Set(["SUPPORT", "PLATFORM_OPERATOR"]);
const SUPPORT_READ_ALL = new Set([
  "SUPPORT",
  "PLATFORM_OPERATOR",
  "PLATFORM_AUDITOR",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface TicketRow {
  id: string;
  reference: string;
  institution_id: string | null;
  requester_user_id: string;
  requester_name: string;
  requester_email: string;
  requester_role: string;
  category: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  assigned_to_user_id: string | null;
  escalation_reason: string | null;
  resolution_summary: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  institution_name?: string | null;
  assignee_name?: string | null;
}

function mapTicket(row: TicketRow) {
  return {
    id: row.id,
    reference: row.reference,
    institutionId: row.institution_id,
    institutionName: row.institution_name ?? null,
    requesterUserId: row.requester_user_id,
    requesterName: row.requester_name,
    requesterEmail: row.requester_email,
    requesterRole: row.requester_role,
    category: row.category,
    subject: row.subject,
    description: row.description,
    priority: row.priority,
    status: row.status,
    assignedToUserId: row.assigned_to_user_id,
    assigneeName: row.assignee_name ?? null,
    escalationReason: row.escalation_reason,
    resolutionSummary: row.resolution_summary,
    resolvedAt: row.resolved_at,
    closedAt: row.closed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const TICKET_SELECT = `
  SELECT t.*, i.legal_name AS institution_name, a.full_name AS assignee_name
  FROM support_ticket t
  LEFT JOIN institution i ON i.id = t.institution_id
  LEFT JOIN platform_user a ON a.id = t.assigned_to_user_id
`;

@Injectable()
export class SupportService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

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

  private canReadAll(user: NgelpPrincipal): boolean {
    return SUPPORT_READ_ALL.has(user.role);
  }

  async createTicket(
    user: NgelpPrincipal,
    input: CreateSupportTicketDto,
    correlationId?: string,
  ) {
    const priority = deriveSupportPriority(input.category, input.priority);
    const created = await this.withTransaction(async (client) => {
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_support_ticket')::text AS seq",
      );
      const reference = `ST-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const { rows } = await client.query<TicketRow>(
        `INSERT INTO support_ticket
           (reference, institution_id, requester_user_id, requester_name, requester_email,
            requester_role, category, subject, description, priority, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'OPEN')
         RETURNING *`,
        [
          reference,
          user.institutionId ?? null,
          user.sub,
          user.email || user.sub,
          user.email || user.sub,
          user.role,
          input.category,
          input.subject.trim(),
          input.description.trim(),
          priority,
        ],
      );
      await this.appendEvent(
        client,
        rows[0].id,
        "TICKET_CREATED",
        null,
        "OPEN",
        user,
        "Ticket submitted.",
        "PUBLIC",
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "SUPPORT_TICKET_CREATED",
          entityType: "support_ticket",
          entityId: rows[0].id,
          detail: `${reference}: ${input.subject.trim()}`,
          resultingState: "OPEN",
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return this.getTicket(user, created.id);
  }

  async listTickets(user: NgelpPrincipal, query: SupportTicketQueryDto = {}) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (this.canReadAll(user)) {
      conditions.push("TRUE");
    } else {
      values.push(user.institutionId ?? null, user.sub);
      conditions.push(
        `(t.institution_id = $1 OR t.requester_user_id = $2)`,
      );
    }
    if (query.status) {
      values.push(query.status.toUpperCase());
      conditions.push(`t.status = $${values.length}`);
    }
    if (query.priority) {
      values.push(query.priority.toUpperCase());
      conditions.push(`t.priority = $${values.length}`);
    }
    if (query.category) {
      values.push(query.category.toUpperCase());
      conditions.push(`t.category = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(t.reference) LIKE $${values.length}
          OR lower(t.subject) LIKE $${values.length}
          OR lower(t.description) LIKE $${values.length}
          OR lower(t.requester_name) LIKE $${values.length})`,
      );
    }
    const page = Math.max(0, Number(query.page ?? 0) || 0);
    const size = Math.min(200, Math.max(1, Number(query.size ?? 50) || 50));
    values.push(size, page * size);
    const { rows } = await this.pool.query<TicketRow>(
      `${TICKET_SELECT}
       WHERE ${conditions.join(" AND ")}
       ORDER BY
         CASE t.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END,
         t.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return { content: rows.map(mapTicket), totalElements: rows.length, page, size };
  }

  async getTicket(user: NgelpPrincipal, idOrReference: string) {
    const ticket = await this.loadTicket(user, idOrReference);
    const events = await this.pool.query(
      `SELECT id, event_type, from_status, to_status, actor_user_id, actor_name,
              actor_role, visibility, detail, metadata, created_at
       FROM support_ticket_event WHERE ticket_id = $1
       ORDER BY created_at ASC`,
      [ticket.id],
    );
    return { ...mapTicket(ticket), events: events.rows };
  }

  async assignTicket(
    user: NgelpPrincipal,
    idOrReference: string,
    input: AssignSupportTicketDto,
    correlationId?: string,
  ) {
    this.assertManager(user, "assign");
    if (!UUID_REGEX.test(input.assigneeUserId)) {
      throw new BadRequestException({
        code: "INVALID_ASSIGNEE",
        detail: "A valid assignee user id is required.",
      });
    }
    const ticket = await this.loadTicket(user, idOrReference);
    if (["RESOLVED", "CLOSED"].includes(ticket.status)) {
      throw new ConflictException({
        code: "TICKET_NOT_ASSIGNABLE",
        detail: `A ${ticket.status} ticket cannot be assigned.`,
      });
    }
    const assignee = await this.pool.query<{ role_code: string; status: string }>(
      "SELECT role_code, status FROM platform_user WHERE id = $1 LIMIT 1",
      [input.assigneeUserId],
    );
    if (!assignee.rows[0]) {
      throw new NotFoundException({
        code: "ASSIGNEE_NOT_FOUND",
        detail: "Assignee not found.",
      });
    }
    if (!SUPPORT_MANAGERS.has(assignee.rows[0].role_code)) {
      throw new BadRequestException({
        code: "ASSIGNEE_NOT_SUPPORT",
        detail: "Tickets can only be assigned to a support officer or platform operator.",
      });
    }
    if (assignee.rows[0].status !== "ACTIVE") {
      throw new ConflictException({
        code: "ASSIGNEE_INACTIVE",
        detail: "The selected support officer is not active.",
      });
    }
    const nextStatus = ticket.status === "OPEN" ? "ASSIGNED" : ticket.status;
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE support_ticket
         SET assigned_to_user_id = $2, status = $3, updated_at = now()
         WHERE id = $1`,
        [ticket.id, input.assigneeUserId, nextStatus],
      );
      await this.appendEvent(
        client,
        ticket.id,
        "TICKET_ASSIGNED",
        ticket.status,
        nextStatus,
        user,
        `Assigned to support officer.`,
        "INTERNAL",
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: ticket.institution_id,
          action: "SUPPORT_TICKET_ASSIGNED",
          entityType: "support_ticket",
          entityId: ticket.id,
          detail: `${ticket.reference} assigned to ${input.assigneeUserId}`,
          previousState: ticket.status,
          resultingState: nextStatus,
          correlationId,
        },
        client,
      );
    });
    return this.getTicket(user, ticket.id);
  }

  async transition(
    user: NgelpPrincipal,
    idOrReference: string,
    input: TransitionSupportTicketDto,
    correlationId?: string,
  ) {
    const ticket = await this.loadTicket(user, idOrReference);
    const isManager = SUPPORT_MANAGERS.has(user.role);
    const isRequester = ticket.requester_user_id === user.sub;
    if (!isManager && !(isRequester && input.targetStatus === "CLOSED")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only a support officer can change this ticket's status.",
      });
    }
    assertSupportTransition(ticket.status, input.targetStatus);
    if (input.targetStatus === "ESCALATED" && input.note.trim().length < 10) {
      throw new BadRequestException({
        code: "ESCALATION_REASON_REQUIRED",
        detail: "Describe why the ticket is being escalated.",
      });
    }
    if (!isManager && ticket.status !== "RESOLVED" && input.targetStatus === "CLOSED") {
      throw new ConflictException({
        code: "TICKET_NOT_RESOLVED",
        detail: "You can only close a resolved ticket.",
      });
    }
    const resolvedAt =
      input.targetStatus === "RESOLVED" ? new Date().toISOString() : null;
    const closedAt =
      input.targetStatus === "CLOSED" ? new Date().toISOString() : null;
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE support_ticket
         SET status = $2,
             escalation_reason = CASE WHEN $2 = 'ESCALATED' THEN $3 ELSE escalation_reason END,
             resolution_summary = CASE WHEN $2 = 'RESOLVED' THEN $3 ELSE resolution_summary END,
             resolved_at = COALESCE($4::timestamptz, resolved_at),
             closed_at = COALESCE($5::timestamptz, closed_at),
             updated_at = now()
         WHERE id = $1`,
        [ticket.id, input.targetStatus, input.note.trim(), resolvedAt, closedAt],
      );
      await this.appendEvent(
        client,
        ticket.id,
        `TICKET_${input.targetStatus}`,
        ticket.status,
        input.targetStatus,
        user,
        input.note.trim(),
        isRequester ? "PUBLIC" : "PUBLIC",
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: ticket.institution_id,
          action: "SUPPORT_TICKET_STATUS_CHANGED",
          entityType: "support_ticket",
          entityId: ticket.id,
          detail: `${ticket.reference}: ${ticket.status} -> ${input.targetStatus}: ${input.note.trim()}`,
          previousState: ticket.status,
          resultingState: input.targetStatus,
          correlationId,
        },
        client,
      );
      if (ticket.requester_user_id !== user.sub) {
        await this.notifications.emit(
          {
            userId: ticket.requester_user_id,
            institutionId: ticket.institution_id,
            category: "workflow",
            title: `Support ticket ${input.targetStatus.replace(/_/g, " ").toLowerCase()}`,
            message: `${ticket.reference}: ${input.note.trim()}`,
            href: "/support",
            entityType: "support_ticket",
            entityId: ticket.id,
          },
          client,
        );
      }
    });
    return this.getTicket(user, ticket.id);
  }

  async comment(
    user: NgelpPrincipal,
    idOrReference: string,
    input: SupportCommentDto,
    correlationId?: string,
  ) {
    const ticket = await this.loadTicket(user, idOrReference);
    if (["CLOSED"].includes(ticket.status)) {
      throw new ConflictException({
        code: "TICKET_CLOSED",
        detail: "A closed ticket cannot receive new messages.",
      });
    }
    const isManager = SUPPORT_MANAGERS.has(user.role);
    const visibility =
      isManager && input.visibility === "INTERNAL" ? "INTERNAL" : "PUBLIC";
    if (!isManager && input.visibility === "INTERNAL") {
      throw new ForbiddenException({
        code: "INTERNAL_NOTE_FORBIDDEN",
        detail: "Only support officers can add internal notes.",
      });
    }
    await this.withTransaction(async (client) => {
      await this.appendEvent(
        client,
        ticket.id,
        "TICKET_COMMENT",
        ticket.status,
        ticket.status,
        user,
        input.detail.trim(),
        visibility,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: ticket.institution_id,
          action: "SUPPORT_TICKET_COMMENT",
          entityType: "support_ticket",
          entityId: ticket.id,
          detail: `${ticket.reference}: ${visibility.toLowerCase()} message`,
          correlationId,
        },
        client,
      );
    });
    return this.getTicket(user, ticket.id);
  }

  async dashboard(user: NgelpPrincipal) {
    if (!SUPPORT_MANAGERS.has(user.role) && user.role !== "PLATFORM_AUDITOR") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Support dashboard access is restricted.",
      });
    }
    const [byStatus, byPriority, byCategory, recent, pendingOnboarding, lockedAccounts, degradedIntegrations] =
      await Promise.all([
        this.pool.query(
          `SELECT status, count(*)::int AS count FROM support_ticket GROUP BY status`,
        ),
        this.pool.query(
          `SELECT priority, count(*)::int AS count FROM support_ticket GROUP BY priority`,
        ),
        this.pool.query(
          `SELECT category, count(*)::int AS count FROM support_ticket GROUP BY category`,
        ),
        this.pool.query<TicketRow>(
          `${TICKET_SELECT} ORDER BY t.created_at DESC LIMIT 8`,
        ),
        this.pool.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM institution WHERE status IN ('PENDING_VERIFICATION', 'DRAFT')`,
        ),
        this.pool.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM platform_user WHERE (locked_until IS NOT NULL AND locked_until > now()) OR failed_login_count >= 5`,
        ),
        this.pool.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM integration_config WHERE status IN ('DEGRADED', 'FAILED')`,
        ),
      ]);
    return {
      byStatus: Object.fromEntries(byStatus.rows.map((r) => [r.status, r.count])),
      byPriority: Object.fromEntries(byPriority.rows.map((r) => [r.priority, r.count])),
      byCategory: Object.fromEntries(byCategory.rows.map((r) => [r.category, r.count])),
      openCount: byStatus.rows
        .filter((r) => !["RESOLVED", "CLOSED"].includes(r.status))
        .reduce((sum, r) => sum + Number(r.count), 0),
      pendingOnboardingCount: pendingOnboarding.rows[0]?.count ?? 0,
      lockedAccountsCount: lockedAccounts.rows[0]?.count ?? 0,
      degradedIntegrationsCount: degradedIntegrations.rows[0]?.count ?? 0,
      recent: recent.rows.map(mapTicket),
      asOf: new Date().toISOString(),
    };
  }

  async listSupportOfficers(user: NgelpPrincipal) {
    this.assertManager(user, "list support officers for");
    const { rows } = await this.pool.query(
      `SELECT id, full_name, email, role_code
       FROM platform_user
       WHERE role_code IN ('SUPPORT', 'PLATFORM_OPERATOR') AND status = 'ACTIVE'
       ORDER BY full_name ASC`,
    );
    return { content: rows, totalElements: rows.length };
  }

  async listOnboardingAssistance(user: NgelpPrincipal, search?: string) {
    if (!this.canReadAll(user)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Support onboarding view is restricted.",
      });
    }
    const values: unknown[] = [];
    const conditions: string[] = ["TRUE"];
    if (search?.trim()) {
      values.push(`%${search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(i.legal_name) LIKE $${values.length} OR lower(i.code) LIKE $${values.length} OR lower(coalesce(i.contact_email, '')) LIKE $${values.length})`,
      );
    }
    const { rows } = await this.pool.query(
      `SELECT i.id, i.code, i.legal_name, i.trading_name, i.institution_type,
              i.status, i.onboarding_status, i.contact_email, i.contact_phone,
              i.region, i.city, i.created_at,
              o.stage AS onboarding_stage, o.checklist_json, o.decision_note,
              (SELECT count(*)::int FROM institution_branch b WHERE b.institution_id = i.id) AS branch_count
       FROM institution i
       LEFT JOIN LATERAL (
         SELECT stage, checklist_json, decision_note
         FROM institution_onboarding
         WHERE institution_id = i.id
         ORDER BY updated_at DESC LIMIT 1
       ) o ON TRUE
       WHERE ${conditions.join(" AND ")}
       ORDER BY (i.status = 'PENDING_VERIFICATION') DESC, i.created_at DESC
       LIMIT 100`,
      values,
    );
    return { content: rows, totalElements: rows.length };
  }

  async listAccountAssistance(user: NgelpPrincipal, search?: string) {
    if (!this.canReadAll(user)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Account assistance access is restricted.",
      });
    }
    const values: unknown[] = [];
    const conditions: string[] = ["TRUE"];
    if (search?.trim()) {
      values.push(`%${search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(u.email) LIKE $${values.length} OR lower(u.full_name) LIKE $${values.length} OR lower(coalesce(i.legal_name, '')) LIKE $${values.length})`,
      );
    }
    const { rows } = await this.pool.query(
      `SELECT u.id, u.email, u.full_name, u.job_title, u.status, u.role_code,
              u.email_verified, u.mfa_required, u.failed_login_count, u.locked_until,
              u.last_login_at, u.institution_id,
              i.legal_name AS institution_name, i.code AS institution_code
       FROM platform_user u
       LEFT JOIN institution i ON i.id = u.institution_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY (u.locked_until IS NOT NULL AND u.locked_until > now()) DESC,
                u.failed_login_count DESC, u.created_at DESC
       LIMIT 120`,
      values,
    );
    return { content: rows, totalElements: rows.length };
  }

  async unlockAccount(
    user: NgelpPrincipal,
    targetUserId: string,
    input: UnlockAccountSupportDto,
    correlationId?: string,
  ) {
    this.assertManager(user, "unlock accounts on");
    if (!UUID_REGEX.test(targetUserId)) {
      throw new BadRequestException({
        code: "INVALID_USER_ID",
        detail: "A valid user id is required.",
      });
    }
    const { rows } = await this.pool.query<{
      id: string;
      email: string;
      institution_id: string | null;
      role_code: string;
      status: string;
    }>(
      `SELECT id, email, institution_id, role_code, status
       FROM platform_user WHERE id = $1 LIMIT 1`,
      [targetUserId],
    );
    const target = rows[0];
    if (!target) {
      throw new NotFoundException({ code: "USER_NOT_FOUND", detail: "User not found." });
    }
    if (target.role_code === "PLATFORM_OPERATOR") {
      throw new ForbiddenException({
        code: "PRIVILEGED_ACCOUNT_PROTECTED",
        detail: "Platform operator accounts cannot be modified through support desk.",
      });
    }
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE platform_user
         SET failed_login_count = 0, locked_until = NULL, updated_at = now()
         WHERE id = $1`,
        [target.id],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: target.institution_id,
          action: "SUPPORT_ACCOUNT_LOCKOUT_CLEARED",
          entityType: "platform_user",
          entityId: target.id,
          detail: `Lockout cleared for ${target.email}${input.ticketId ? ` (ticket ${input.ticketId})` : ""}: ${input.reason.trim()}`,
          resultingState: target.status,
          correlationId,
        },
        client,
      );
    });
    return { unlocked: true, userId: target.id, email: target.email };
  }

  async listIntegrationHealth(user: NgelpPrincipal) {
    if (!this.canReadAll(user)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Support integration view is restricted.",
      });
    }
    const [configs, events] = await Promise.all([
      this.pool.query(
        `SELECT ic.id, ic.institution_id, i.legal_name AS institution_name,
                ic.adapter_type, ic.provider_name, ic.mode, ic.status,
                ic.last_health_check_at, ic.last_error, ic.updated_at
         FROM integration_config ic
         LEFT JOIN institution i ON i.id = ic.institution_id
         ORDER BY (ic.status = 'DEGRADED' OR ic.status = 'FAILED') DESC, ic.updated_at DESC
         LIMIT 100`,
      ),
      this.pool.query(
        `SELECT ie.id, ie.institution_id, i.legal_name AS institution_name,
                ie.direction, ie.event_type, ie.status, ie.http_status,
                ie.attempt_count, ie.error_code, ie.created_at
         FROM integration_event ie
         LEFT JOIN institution i ON i.id = ie.institution_id
         ORDER BY ie.created_at DESC
         LIMIT 50`,
      ),
    ]);
    return {
      configs: configs.rows,
      events: events.rows,
    };
  }

  async listAccessGrants(user: NgelpPrincipal, ticketIdOrRef: string) {
    const ticket = await this.loadTicket(user, ticketIdOrRef);
    const { rows } = await this.pool.query(
      `SELECT sag.*, u.full_name AS granted_to_name, i.legal_name AS institution_name
       FROM support_access_grant sag
       LEFT JOIN platform_user u ON u.id = sag.granted_to_user_id
       LEFT JOIN institution i ON i.id = sag.institution_id
       WHERE sag.ticket_id = $1
       ORDER BY sag.created_at DESC`,
      [ticket.id],
    );
    return { content: rows, totalElements: rows.length };
  }

  async createAccessGrant(
    user: NgelpPrincipal,
    ticketIdOrRef: string,
    input: SupportAccessGrantDto,
    correlationId?: string,
  ) {
    this.assertManager(user, "create purpose-bound access grants on");
    const ticket = await this.loadTicket(user, ticketIdOrRef);
    const minutes = Math.min(Math.max(Number(input.durationMinutes ?? 60) || 60, 15), 480);
    const instId = input.institutionId || ticket.institution_id || null;
    if (instId && !UUID_REGEX.test(instId)) {
      throw new BadRequestException({
        code: "INVALID_INSTITUTION_ID",
        detail: "A valid institution id is required.",
      });
    }
    const created = await this.withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO support_access_grant
           (ticket_id, institution_id, granted_to_user_id, approved_by_user_id,
            purpose, scope, status, expires_at)
         VALUES ($1,$2,$3,$3,$4,$5,'ACTIVE', now() + ($6 || ' minutes')::interval)
         RETURNING *`,
        [ticket.id, instId, user.sub, input.purpose.trim(), input.scope, String(minutes)],
      );
      await this.appendEvent(
        client,
        ticket.id,
        "SUPPORT_ACCESS_GRANTED",
        ticket.status,
        ticket.status,
        user,
        `Purpose-bound ${input.scope} access granted for ${minutes}m: ${input.purpose.trim()}`,
        "INTERNAL",
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: instId,
          action: "SUPPORT_PURPOSE_BOUND_ACCESS_GRANTED",
          entityType: "support_access_grant",
          entityId: rows[0].id,
          detail: `${ticket.reference} (${input.scope}, ${minutes}m): ${input.purpose.trim()}`,
          resultingState: "ACTIVE",
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return created;
  }

  async revokeAccessGrant(
    user: NgelpPrincipal,
    grantId: string,
    correlationId?: string,
  ) {
    this.assertManager(user, "revoke access grants on");
    if (!UUID_REGEX.test(grantId)) {
      throw new BadRequestException({
        code: "INVALID_GRANT_ID",
        detail: "A valid access grant id is required.",
      });
    }
    const { rows } = await this.pool.query(
      `UPDATE support_access_grant
       SET status = 'REVOKED', revoked_at = now()
       WHERE id = $1 AND status = 'ACTIVE'
       RETURNING *`,
      [grantId],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "GRANT_NOT_FOUND",
        detail: "Active support access grant not found.",
      });
    }
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: rows[0].institution_id,
      action: "SUPPORT_PURPOSE_BOUND_ACCESS_REVOKED",
      entityType: "support_access_grant",
      entityId: rows[0].id,
      detail: `Support access grant ${rows[0].id} revoked`,
      previousState: "ACTIVE",
      resultingState: "REVOKED",
      correlationId,
    });
    return rows[0];
  }

  private assertManager(user: NgelpPrincipal, action: string): void {
    if (!SUPPORT_MANAGERS.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: `Only a support officer may ${action} tickets.`,
      });
    }
  }

  private async loadTicket(
    user: NgelpPrincipal,
    idOrReference: string,
  ): Promise<TicketRow> {
    if (!UUID_REGEX.test(idOrReference) && !idOrReference.startsWith("ST-")) {
      throw new BadRequestException({
        code: "INVALID_TICKET_ID",
        detail: "A valid ticket id or reference is required.",
      });
    }
    const { rows } = await this.pool.query<TicketRow>(
      `${TICKET_SELECT}
       WHERE (t.id::text = $1 OR upper(t.reference) = upper($1))
       LIMIT 1`,
      [idOrReference],
    );
    const ticket = rows[0];
    if (!ticket) {
      throw new NotFoundException({
        code: "TICKET_NOT_FOUND",
        detail: "Support ticket not found.",
      });
    }
    if (this.canReadAll(user)) return ticket;
    if (
      ticket.requester_user_id !== user.sub &&
      (!user.institutionId || ticket.institution_id !== user.institutionId)
    ) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The support ticket is outside your scope.",
      });
    }
    return ticket;
  }

  private async appendEvent(
    client: PoolClient,
    ticketId: string,
    eventType: string,
    fromStatus: string | null,
    toStatus: string,
    user: NgelpPrincipal,
    detail: string,
    visibility: "PUBLIC" | "INTERNAL",
  ): Promise<void> {
    await client.query(
      `INSERT INTO support_ticket_event
         (ticket_id, event_type, from_status, to_status, actor_user_id,
          actor_name, actor_role, visibility, detail)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        ticketId,
        eventType,
        fromStatus,
        toStatus,
        user.sub,
        user.email || user.sub,
        user.role,
        visibility,
        detail.slice(0, 2000),
      ],
    );
  }
}
