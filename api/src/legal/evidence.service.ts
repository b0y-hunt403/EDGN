import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import { DocumentsService } from "../documents/documents.service";
import { UpdateEvidenceLinksDto } from "./legal.dto";
import { LegalHoldService } from "./legal-hold.service";
import { assertEvidenceCategory, assertEvidenceVoidAllowed } from "./legal-state";

const GLOBAL_READ_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
]);

const EVIDENCE_WRITE_ROLES = new Set([
  "APPLICANT",
  "BENEFICIARY_OFFICER",
  "BENEFICIARY",
  "ISSUER_MAKER",
  "ISSUER_CHECKER",
  "ISSUER_APPROVER",
  "ISSUER_OFFICER",
  "ISSUER_SIGNATORY",
  "INSTITUTION_ADMIN",
  "PLATFORM_OPERATOR",
  "COURT_ADMIN",
  "JUDGE",
  "COURT_CLERK",
  "COURT_REGISTRY",
]);

const EVIDENCE_MANAGE_ROLES = new Set([
  "ISSUER_APPROVER",
  "INSTITUTION_ADMIN",
  "PLATFORM_OPERATOR",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface EvidenceRow {
  id: string;
  reference: string;
  document_id: string;
  guarantee_id: string | null;
  claim_id: string | null;
  dispute_id: string | null;
  judicial_case_id: string | null;
  legal_hold_id: string | null;
  issuer_institution_id: string | null;
  category: string;
  title: string;
  description: string | null;
  status: string;
  retention_until: string | null;
  registered_by_user_id: string;
  voided_by_user_id: string | null;
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
  updated_at: string;
  original_filename?: string;
  mime_type?: string;
  size_bytes?: string | number;
  sha256_hash?: string;
  version_no?: number;
  uploaded_by_user_id?: string;
  document_created_at?: string;
  guarantee_reference?: string | null;
  dispute_reference?: string | null;
  legal_hold_reference?: string | null;
  judicial_case_reference?: string | null;
  registered_by_name?: string | null;
}

function has(user: NgelpPrincipal, permission: string): boolean {
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

function mapEvidence(row: EvidenceRow) {
  return {
    id: row.id,
    reference: row.reference,
    documentId: row.document_id,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference ?? null,
    claimId: row.claim_id,
    disputeId: row.dispute_id,
    disputeReference: row.dispute_reference ?? null,
    judicialCaseId: row.judicial_case_id,
    judicialCaseReference: row.judicial_case_reference ?? null,
    legalHoldId: row.legal_hold_id,
    legalHoldReference: row.legal_hold_reference ?? null,
    issuerInstitutionId: row.issuer_institution_id,
    category: row.category,
    title: row.title,
    description: row.description,
    status: row.status,
    retentionUntil: row.retention_until,
    registeredByUserId: row.registered_by_user_id,
    registeredByName: row.registered_by_name ?? null,
    voidedByUserId: row.voided_by_user_id,
    voidReason: row.void_reason,
    voidedAt: row.voided_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    document: {
      id: row.document_id,
      originalFilename: row.original_filename ?? null,
      mimeType: row.mime_type ?? null,
      sizeBytes: Number(row.size_bytes ?? 0),
      sha256Hash: row.sha256_hash ?? null,
      versionNo: Number(row.version_no ?? 1),
      uploadedByUserId: row.uploaded_by_user_id ?? null,
      createdAt: row.document_created_at ?? row.created_at,
    },
  };
}

const EVIDENCE_SELECT = `
  SELECT e.*, d.original_filename, d.mime_type, d.size_bytes, d.sha256_hash,
         d.version_no, d.uploaded_by_user_id, d.created_at AS document_created_at,
         g.reference AS guarantee_reference,
         dp.case_number AS dispute_reference,
         lh.reference AS legal_hold_reference,
         jc.reference AS judicial_case_reference,
         u.full_name AS registered_by_name
  FROM evidence_record e
  JOIN document d ON d.id = e.document_id
  LEFT JOIN guarantee g ON g.id = e.guarantee_id
  LEFT JOIN dispute dp ON dp.id = e.dispute_id
  LEFT JOIN legal_hold lh ON lh.id = e.legal_hold_id
  LEFT JOIN judicial_case jc ON jc.id = e.judicial_case_id
  LEFT JOIN platform_user u ON u.id = e.registered_by_user_id
`;

@Injectable()
export class EvidenceService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly documents: DocumentsService,
    private readonly legalHolds: LegalHoldService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  private scope(user: NgelpPrincipal): { global: boolean; institutionId: string } {
    const global = GLOBAL_READ_ROLES.has(user.role);
    if (!global && !user.institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An institution context is required.",
      });
    }
    return { global, institutionId: user.institutionId ?? "" };
  }

  private visibilitySql(): string {
    return `(
      $1::boolean
      OR e.issuer_institution_id = $2
      OR d.owner_institution_id = $2
      OR EXISTS (
        SELECT 1 FROM guarantee g2
        WHERE g2.id = e.guarantee_id
          AND (g2.applicant_institution_id = $2 OR g2.issuer_institution_id = $2 OR g2.beneficiary_institution_id = $2)
      )
      OR EXISTS (
        SELECT 1 FROM claim c JOIN guarantee g3 ON g3.id = c.guarantee_id
        WHERE c.id = e.claim_id
          AND (g3.applicant_institution_id = $2 OR g3.issuer_institution_id = $2
               OR g3.beneficiary_institution_id = $2 OR c.claimant_institution_id = $2)
      )
      OR EXISTS (
        SELECT 1 FROM dispute dp JOIN guarantee g4 ON g4.id = dp.guarantee_id
        WHERE dp.id = e.dispute_id
          AND (g4.applicant_institution_id = $2 OR g4.issuer_institution_id = $2 OR g4.beneficiary_institution_id = $2)
      )
      OR EXISTS (
        SELECT 1 FROM judicial_case jc
        WHERE jc.id = e.judicial_case_id
          AND (jc.court_institution_id = $2 OR jc.issuer_institution_id = $2)
      )
    )`;
  }

  private async getScoped(
    user: NgelpPrincipal,
    idOrRef: string,
  ): Promise<EvidenceRow> {
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query<EvidenceRow>(
      `${EVIDENCE_SELECT}
       WHERE (e.id::text = $3 OR upper(e.reference) = upper($3))
         AND ${this.visibilitySql()}
       LIMIT 1`,
      [global, institutionId, idOrRef],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "EVIDENCE_NOT_FOUND",
        detail: "Evidence not found in your scope.",
      });
    }
    return rows[0];
  }

  private async assertLinkAccess(
    user: NgelpPrincipal,
    input: {
      guaranteeId?: string;
      claimId?: string;
      disputeId?: string;
      judicialCaseId?: string;
    },
  ): Promise<{ guaranteeId: string | null; disputeId: string | null }> {
    const { global, institutionId } = this.scope(user);
    let guaranteeId = input.guaranteeId ?? null;
    let disputeId = input.disputeId ?? null;

    if (disputeId) {
      if (!UUID_REGEX.test(disputeId)) {
        throw new BadRequestException({
          code: "INVALID_DISPUTE_ID",
          detail: "A valid dispute id is required.",
        });
      }
      const { rows } = await this.pool.query<{
        guarantee_id: string;
        applicant_institution_id: string;
        issuer_institution_id: string;
        beneficiary_institution_id: string;
      }>(
        `SELECT d.guarantee_id, g.applicant_institution_id, g.issuer_institution_id,
                g.beneficiary_institution_id
         FROM dispute d JOIN guarantee g ON g.id = d.guarantee_id
         WHERE d.id = $1 LIMIT 1`,
        [disputeId],
      );
      const row = rows[0];
      if (!row) {
        throw new NotFoundException({ code: "DISPUTE_NOT_FOUND", detail: "Dispute not found." });
      }
      const allowed =
        global ||
        row.issuer_institution_id === institutionId ||
        row.applicant_institution_id === institutionId ||
        row.beneficiary_institution_id === institutionId;
      if (!allowed) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "Cannot attach evidence to a dispute outside your scope.",
        });
      }
      if (guaranteeId && guaranteeId !== row.guarantee_id) {
        throw new BadRequestException({
          code: "DISPUTE_LINK_MISMATCH",
          detail: "Dispute does not belong to the selected guarantee.",
        });
      }
      guaranteeId = row.guarantee_id;
    }

    if (input.claimId) {
      if (!UUID_REGEX.test(input.claimId)) {
        throw new BadRequestException({ code: "INVALID_CLAIM_ID", detail: "A valid claim id is required." });
      }
      const { rows } = await this.pool.query<{ guarantee_id: string }>(
        "SELECT guarantee_id FROM claim WHERE id = $1 LIMIT 1",
        [input.claimId],
      );
      if (!rows[0]) {
        throw new NotFoundException({ code: "CLAIM_NOT_FOUND", detail: "Claim not found." });
      }
      if (guaranteeId && guaranteeId !== rows[0].guarantee_id) {
        throw new BadRequestException({
          code: "CLAIM_LINK_MISMATCH",
          detail: "Claim does not belong to the selected guarantee.",
        });
      }
      guaranteeId = rows[0].guarantee_id;
    }

    if (guaranteeId) {
      if (!UUID_REGEX.test(guaranteeId)) {
        throw new BadRequestException({
          code: "INVALID_GUARANTEE_ID",
          detail: "A valid guarantee id is required.",
        });
      }
      const { rows } = await this.pool.query(
        `SELECT id FROM guarantee
         WHERE id = $1
           AND ($2::boolean OR applicant_institution_id = $3 OR issuer_institution_id = $3
                OR beneficiary_institution_id = $3)
         LIMIT 1`,
        [guaranteeId, global, institutionId],
      );
      if (!rows[0]) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "The guarantee is outside your institution scope.",
        });
      }
    }

    if (input.judicialCaseId) {
      const { rows } = await this.pool.query<{
        guarantee_id: string;
        court_institution_id: string | null;
        issuer_institution_id: string;
      }>(
        `SELECT guarantee_id, court_institution_id, issuer_institution_id
         FROM judicial_case WHERE id = $1 LIMIT 1`,
        [input.judicialCaseId],
      );
      if (!rows[0]) {
        throw new NotFoundException({
          code: "JUDICIAL_CASE_NOT_FOUND",
          detail: "Judicial case not found.",
        });
      }
      const allowed =
        global ||
        rows[0].court_institution_id === institutionId ||
        rows[0].issuer_institution_id === institutionId;
      if (!allowed) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "The judicial case is outside your institution or court scope.",
        });
      }
      if (guaranteeId && guaranteeId !== rows[0].guarantee_id) {
        throw new BadRequestException({
          code: "JUDICIAL_LINK_MISMATCH",
          detail: "Judicial case does not belong to the selected guarantee.",
        });
      }
      guaranteeId = rows[0].guarantee_id;
    }

    if (!guaranteeId && !input.claimId && !disputeId && !input.judicialCaseId) {
      throw new BadRequestException({
        code: "EVIDENCE_LINK_REQUIRED",
        detail: "Evidence must be linked to a guarantee, claim, dispute, or judicial case.",
      });
    }
    return { guaranteeId, disputeId };
  }

  async upload(
    user: NgelpPrincipal,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    meta: {
      guaranteeId?: string;
      claimId?: string;
      disputeId?: string;
      judicialCaseId?: string;
      legalHoldId?: string;
      category: string;
      title: string;
      description?: string;
      retentionUntil?: string;
    },
    correlationId?: string,
  ) {
    if (!EVIDENCE_WRITE_ROLES.has(user.role) && !has(user, "evidence:upload")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your role cannot register evidence.",
      });
    }
    if (!file?.buffer || !file.size) {
      throw new BadRequestException({
        code: "FILE_REQUIRED",
        detail: "Attach a non-empty evidence file.",
      });
    }
    if (!meta.title || meta.title.trim().length < 2) {
      throw new BadRequestException({
        code: "TITLE_REQUIRED",
        detail: "An evidence title is required.",
      });
    }
    const category = assertEvidenceCategory(meta.category || "OTHER");
    const links = await this.assertLinkAccess(user, meta);

    const sha256 = createHash("sha256").update(file.buffer).digest("hex");
    if (links.guaranteeId) {
      const existing = await this.pool.query<EvidenceRow>(
        `${EVIDENCE_SELECT}
         WHERE e.status = 'ACTIVE'
           AND d.sha256_hash = $1
           AND e.guarantee_id = $2
           AND (e.dispute_id IS NOT DISTINCT FROM $3)
         LIMIT 1`,
        [sha256, links.guaranteeId, links.disputeId],
      );
      if (existing.rows[0]) {
        return {
          duplicate: true,
          evidence: mapEvidence(existing.rows[0]),
          message: "An identical file is already registered for this matter.",
        };
      }
    }

    const entityType = links.disputeId ? "DISPUTE" : meta.claimId ? "CLAIM" : "GUARANTEE";
    const entityId = links.disputeId ?? meta.claimId ?? links.guaranteeId;
    if (!entityId) {
      throw new BadRequestException({
        code: "EVIDENCE_LINK_REQUIRED",
        detail: "Evidence must be linked to an existing matter.",
      });
    }

    const document = await this.documents.upload(
      user,
      file,
      {
        entityType,
        entityId,
        category: `LEGAL_EVIDENCE:${category}`,
        classification: "LEGAL_EVIDENCE",
      },
      correlationId,
    );

    const seq = await this.pool.query<{ seq: string }>(
      "SELECT nextval('seq_evidence')::text AS seq",
    );
    const reference = `EV-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
    let evidenceId: string;
    try {
      const inserted = await this.pool.query<EvidenceRow>(
        `INSERT INTO evidence_record
           (reference, document_id, guarantee_id, claim_id, dispute_id, judicial_case_id,
            legal_hold_id, issuer_institution_id, category, title, description,
            retention_until, registered_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING *`,
        [
          reference,
          document.id,
          links.guaranteeId,
          meta.claimId ?? null,
          links.disputeId,
          meta.judicialCaseId ?? null,
          meta.legalHoldId ?? null,
          user.institutionId,
          category,
          meta.title.trim(),
          meta.description?.trim() || null,
          meta.retentionUntil ?? null,
          user.sub,
        ],
      );
      evidenceId = inserted.rows[0].id;
    } catch (error) {
      await this.audit.record({
        actorEmail: user.email,
        actorUserId: user.sub,
        institutionId: user.institutionId,
        action: "EVIDENCE_REGISTRATION_FAILED",
        entityType: "document",
        entityId: document.id,
        detail: error instanceof Error ? error.message : "Evidence registration failed.",
        correlationId,
      });
      throw error;
    }

    await this.pool.query(
      `INSERT INTO evidence_access_log
         (evidence_id, document_id, actor_user_id, actor_institution_id, action, outcome, detail)
       VALUES ($1,$2,$3,$4,'UPLOAD','ALLOWED',$5)`,
      [evidenceId, document.id, user.sub, user.institutionId, `sha256:${sha256.slice(0, 16)}`],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "EVIDENCE_REGISTERED",
      entityType: "evidence",
      entityId: evidenceId,
      detail: `${reference} ${category} sha256:${sha256.slice(0, 12)}`,
      correlationId,
    });
    await this.notifications.emit(
      {
        institutionId: user.institutionId,
        category: "workflow",
        title: "Evidence registered",
        message: `${reference} was added to the evidence repository.`,
        href: `/bank/evidence`,
        entityType: "evidence",
        entityId: evidenceId,
      },
    );

    return { duplicate: false, evidence: await this.get(user, evidenceId) };
  }

  async list(
    user: NgelpPrincipal,
    query: {
      guaranteeId?: string;
      claimId?: string;
      disputeId?: string;
      status?: string;
      search?: string;
    } = {},
  ) {
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    const conditions = [this.visibilitySql()];
    if (query.guaranteeId) {
      values.push(query.guaranteeId);
      conditions.push(`e.guarantee_id = $${values.length}`);
    }
    if (query.claimId) {
      values.push(query.claimId);
      conditions.push(`e.claim_id = $${values.length}`);
    }
    if (query.disputeId) {
      values.push(query.disputeId);
      conditions.push(`e.dispute_id = $${values.length}`);
    }
    if (query.status) {
      values.push(query.status.toUpperCase());
      conditions.push(`e.status = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(e.title) LIKE $${values.length} OR lower(e.reference) LIKE $${values.length}
          OR lower(d.original_filename) LIKE $${values.length})`,
      );
    }
    const { rows } = await this.pool.query<EvidenceRow>(
      `${EVIDENCE_SELECT}
       WHERE ${conditions.join(" AND ")}
       ORDER BY e.created_at DESC
       LIMIT 300`,
      values,
    );
    return { content: rows.map(mapEvidence), totalElements: rows.length };
  }

  async get(user: NgelpPrincipal, idOrRef: string) {
    const evidence = await this.getScoped(user, idOrRef);
    const [access, hold] = await Promise.all([
      this.pool.query(
        `SELECT l.*, u.full_name AS actor_name, i.legal_name AS actor_institution_name
         FROM evidence_access_log l
         LEFT JOIN platform_user u ON u.id = l.actor_user_id
         LEFT JOIN institution i ON i.id = l.actor_institution_id
         WHERE l.evidence_id = $1 ORDER BY l.created_at DESC LIMIT 200`,
        [evidence.id],
      ),
      evidence.guarantee_id
        ? this.legalHolds.activeHoldForGuarantee(user, evidence.guarantee_id)
        : Promise.resolve(null),
    ]);
    return {
      ...mapEvidence(evidence),
      activeLegalHold: hold,
      accessHistory: access.rows.map((row) => ({
        id: row.id,
        action: row.action,
        outcome: row.outcome,
        actorName: row.actor_name,
        actorInstitutionName: row.actor_institution_name,
        detail: row.detail,
        createdAt: row.created_at,
      })),
    };
  }

  async verify(user: NgelpPrincipal, idOrRef: string, correlationId?: string) {
    const evidence = await this.getScoped(user, idOrRef);
    const integrity = await this.documents.verifyIntegrity(
      user,
      evidence.document_id,
      correlationId,
    );
    await this.pool.query(
      `INSERT INTO evidence_access_log
         (evidence_id, document_id, actor_user_id, actor_institution_id, action, outcome, detail)
       VALUES ($1,$2,$3,$4,'VERIFY',$5,$6)`,
      [
        evidence.id,
        evidence.document_id,
        user.sub,
        user.institutionId,
        integrity.intact ? "ALLOWED" : "DENIED",
        `expected:${integrity.expectedHash.slice(0, 16)} actual:${integrity.actualHash?.slice(0, 16) ?? "missing"}`,
      ],
    );
    return {
      evidenceId: evidence.id,
      reference: evidence.reference,
      ...integrity,
    };
  }

  async download(
    user: NgelpPrincipal,
    idOrRef: string,
    meta: { ip?: string; userAgent?: string } = {},
    correlationId?: string,
  ) {
    const evidence = await this.getScoped(user, idOrRef);
    if (evidence.status !== "ACTIVE") {
      throw new ConflictException({
        code: "EVIDENCE_VOID",
        detail: "Voided evidence cannot be downloaded.",
      });
    }
    try {
      const file = await this.documents.download(
        user,
        evidence.document_id,
        correlationId,
      );
      await this.pool.query(
        `INSERT INTO evidence_access_log
           (evidence_id, document_id, actor_user_id, actor_institution_id, action, outcome,
            ip_address, user_agent)
         VALUES ($1,$2,$3,$4,'DOWNLOAD','ALLOWED',$5,$6)`,
        [
          evidence.id,
          evidence.document_id,
          user.sub,
          user.institutionId,
          meta.ip?.slice(0, 80) ?? null,
          meta.userAgent?.slice(0, 500) ?? null,
        ],
      );
      return file;
    } catch (error) {
      await this.pool.query(
        `INSERT INTO evidence_access_log
           (evidence_id, document_id, actor_user_id, actor_institution_id, action, outcome, detail)
         VALUES ($1,$2,$3,$4,'DOWNLOAD','DENIED',$5)`,
        [
          evidence.id,
          evidence.document_id,
          user.sub,
          user.institutionId,
          error instanceof Error ? error.message.slice(0, 500) : "Denied",
        ],
      );
      throw error;
    }
  }

  async updateLinks(
    user: NgelpPrincipal,
    idOrRef: string,
    input: UpdateEvidenceLinksDto,
    correlationId?: string,
  ) {
    if (!EVIDENCE_MANAGE_ROLES.has(user.role) && !has(user, "evidence:manage")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized evidence managers may relink evidence.",
      });
    }
    const evidence = await this.getScoped(user, idOrRef);
    if (evidence.status !== "ACTIVE") {
      throw new ConflictException({
        code: "EVIDENCE_VOID",
        detail: "Voided evidence cannot be modified.",
      });
    }
    if (input.legalHoldId) {
      const { rows } = await this.pool.query(
        "SELECT id FROM legal_hold WHERE id = $1 AND guarantee_id = $2 LIMIT 1",
        [input.legalHoldId, evidence.guarantee_id],
      );
      if (!rows[0]) {
        throw new BadRequestException({
          code: "LEGAL_HOLD_LINK_MISMATCH",
          detail: "Legal hold does not belong to the evidence guarantee.",
        });
      }
    }
    if (input.judicialCaseId) {
      const { rows } = await this.pool.query(
        "SELECT id FROM judicial_case WHERE id = $1 AND guarantee_id = $2 LIMIT 1",
        [input.judicialCaseId, evidence.guarantee_id],
      );
      if (!rows[0]) {
        throw new BadRequestException({
          code: "JUDICIAL_LINK_MISMATCH",
          detail: "Judicial case does not belong to the evidence guarantee.",
        });
      }
    }
    await this.pool.query(
      `UPDATE evidence_record
       SET legal_hold_id = COALESCE($2, legal_hold_id),
           judicial_case_id = COALESCE($3, judicial_case_id),
           category = COALESCE($4, category),
           title = COALESCE($5, title),
           description = COALESCE($6, description),
           retention_until = COALESCE($7, retention_until),
           updated_at = now()
       WHERE id = $1`,
      [
        evidence.id,
        input.legalHoldId ?? null,
        input.judicialCaseId ?? null,
        input.category ? assertEvidenceCategory(input.category) : null,
        input.title?.trim() || null,
        input.description?.trim() || null,
        input.retentionUntil ?? null,
      ],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: evidence.issuer_institution_id ?? user.institutionId,
      action: "EVIDENCE_LINKS_UPDATED",
      entityType: "evidence",
      entityId: evidence.id,
      detail: `Updated evidence ${evidence.reference}`,
      correlationId,
    });
    return this.get(user, evidence.id);
  }

  async void(
    user: NgelpPrincipal,
    idOrRef: string,
    reason: string,
    correlationId?: string,
  ) {
    if (!EVIDENCE_MANAGE_ROLES.has(user.role) && !has(user, "evidence:delete")) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized evidence managers may void evidence.",
      });
    }
    const evidence = await this.getScoped(user, idOrRef);
    const activeLegalHold = evidence.guarantee_id
      ? await this.legalHolds.hasActiveHold(evidence.guarantee_id)
      : false;
    assertEvidenceVoidAllowed({
      activeLegalHold,
      status: evidence.status,
    });

    await this.pool.query(
      `UPDATE evidence_record
       SET status = 'VOID', voided_by_user_id = $2, void_reason = $3, voided_at = now(),
           updated_at = now()
       WHERE id = $1`,
      [evidence.id, user.sub, reason.trim()],
    );
    await this.pool.query(
      `UPDATE document SET scan_status = 'VOIDED' WHERE id = $1`,
      [evidence.document_id],
    );
    await this.pool.query(
      `INSERT INTO evidence_access_log
         (evidence_id, document_id, actor_user_id, actor_institution_id, action, outcome, detail)
       VALUES ($1,$2,$3,$4,'VOID','ALLOWED',$5)`,
      [evidence.id, evidence.document_id, user.sub, user.institutionId, reason.trim()],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: evidence.issuer_institution_id ?? user.institutionId,
      action: "EVIDENCE_VOIDED",
      entityType: "evidence",
      entityId: evidence.id,
      detail: `${evidence.reference}: ${reason}`,
      previousState: evidence.status,
      resultingState: "VOID",
      correlationId,
    });
    return this.get(user, evidence.id);
  }
}
