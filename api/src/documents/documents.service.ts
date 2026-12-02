import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { Pool } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { PG_POOL } from "../database";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

function matchesMagicSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return mimeType === "text/plain";
  if (mimeType === "application/pdf") {
    return buffer.subarray(0, 4).toString("ascii") === "%PDF";
  }
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return buffer[0] === 0x50 && buffer[1] === 0x4b; // ZIP container
  }
  return mimeType === "text/plain";
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180) || "document.bin";
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_ENTITY_TYPES = new Set([
  "APPLICATION",
  "GUARANTEE",
  "CLAIM",
  "DISPUTE",
  "ONBOARDING",
]);

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private uploadDir(): string {
    const dir = resolve(
      process.cwd(),
      this.config.get<string>("UPLOAD_DIR") ?? "storage/documents",
    );
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  private safeStoragePath(storageKey: string): string {
    if (
      !storageKey ||
      storageKey.includes("\0") ||
      storageKey.includes("/") ||
      storageKey.includes("\\") ||
      storageKey.includes("..")
    ) {
      throw new ForbiddenException({
        code: "INVALID_STORAGE_KEY",
        detail: "Invalid document storage key.",
      });
    }
    const baseDir = this.uploadDir();
    const target = resolve(baseDir, storageKey);
    if (!target.startsWith(`${baseDir}${sep}`)) {
      throw new ForbiddenException({
        code: "INVALID_STORAGE_KEY",
        detail: "Storage path escapes document vault boundary.",
      });
    }
    return target;
  }

  private async institutionName(institutionId: string | null): Promise<string | null> {
    if (!institutionId) return null;
    const instRes = await this.pool.query<{ legal_name: string }>(
      "SELECT legal_name FROM institution WHERE id = $1 LIMIT 1",
      [institutionId],
    );
    return instRes.rows[0]?.legal_name ?? null;
  }

  private visibilityConditionSql(): string {
    return `($1::boolean
      OR d.owner_institution_id = $2
      OR EXISTS (
        SELECT 1 FROM guarantee_application ga
        WHERE ga.id = d.entity_id
          AND (ga.applicant_institution_id = $2 OR ga.issuer_institution_id = $2 OR ga.beneficiary_institution_id = $2)
      )
      OR EXISTS (
        SELECT 1 FROM guarantee g
        WHERE g.id = d.entity_id
          AND (g.applicant_institution_id = $2 OR g.issuer_institution_id = $2 OR g.beneficiary_institution_id = $2
               OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3)))
      )
      OR EXISTS (
        SELECT 1 FROM claim c
        JOIN guarantee g ON g.id = c.guarantee_id
        WHERE c.id = d.entity_id
          AND (g.applicant_institution_id = $2 OR g.issuer_institution_id = $2 OR g.beneficiary_institution_id = $2
               OR c.claimant_institution_id = $2
               OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3)))
      )
      OR EXISTS (
        SELECT 1 FROM dispute dp
        JOIN guarantee g ON g.id = dp.guarantee_id
        WHERE dp.id = d.entity_id
          AND (g.applicant_institution_id = $2 OR g.issuer_institution_id = $2 OR g.beneficiary_institution_id = $2
               OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3)))
      ))`;
  }

  private maxBytes(): number {
    return Number(this.config.get<string>("MAX_UPLOAD_BYTES") ?? 10 * 1024 * 1024);
  }

  /**
   * Legal holds suspend prohibited modification. New evidence may still be added during a
   * hold, but an existing document cannot be replaced by a new version.
   */
  private async assertNoHoldForVersioning(entityType: string, entityId: string): Promise<void> {
    const upper = entityType.toUpperCase();
    let query: string | null = null;
    if (upper === "GUARANTEE") {
      query = `SELECT 1 FROM legal_hold lh
               WHERE lh.guarantee_id = $1 AND lh.status = ANY($2::text[])
                 AND lh.effective_date <= CURRENT_DATE
                 AND (lh.expiry_date IS NULL OR lh.expiry_date >= CURRENT_DATE)
               LIMIT 1`;
    } else if (upper === "CLAIM") {
      query = `SELECT 1 FROM legal_hold lh
               JOIN claim c ON c.guarantee_id = lh.guarantee_id
               WHERE c.id = $1 AND lh.status = ANY($2::text[])
                 AND lh.effective_date <= CURRENT_DATE
                 AND (lh.expiry_date IS NULL OR lh.expiry_date >= CURRENT_DATE)
               LIMIT 1`;
    } else if (upper === "DISPUTE") {
      query = `SELECT 1 FROM legal_hold lh
               JOIN dispute d ON d.guarantee_id = lh.guarantee_id
               WHERE d.id = $1 AND lh.status = ANY($2::text[])
                 AND lh.effective_date <= CURRENT_DATE
                 AND (lh.expiry_date IS NULL OR lh.expiry_date >= CURRENT_DATE)
               LIMIT 1`;
    }
    if (!query) return;
    const { rows } = await this.pool.query(query, [
      entityId,
      ["ACTIVE", "UNDER_REVIEW", "RELEASE_REQUESTED"],
    ]);
    if (rows[0]) {
      throw new ForbiddenException({
        code: "LEGAL_HOLD_ACTIVE",
        detail: "Document versioning is suspended while a legal hold is active.",
      });
    }
  }

  async upload(
    user: NgelpPrincipal,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    meta: {
      entityType: string;
      entityId: string;
      category: string;
      classification?: string;
      parentDocumentId?: string;
    },
    correlationId?: string,
  ) {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException({
        code: "FILE_REQUIRED",
        detail: "Attach a non-empty file to upload.",
      });
    }
    if (file.size > this.maxBytes()) {
      throw new BadRequestException({
        code: "FILE_TOO_LARGE",
        detail: `File exceeds maximum allowed size of ${Math.round(this.maxBytes() / (1024 * 1024))} MB.`,
      });
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException({
        code: "UNSUPPORTED_MEDIA_TYPE",
        detail: "Allowed file types: PDF, PNG, JPEG, DOCX, and TXT.",
      });
    }
    if (!matchesMagicSignature(file.buffer, file.mimetype)) {
      throw new BadRequestException({
        code: "MIME_SIGNATURE_MISMATCH",
        detail: "File binary header does not match the declared MIME type.",
      });
    }

    await this.assertEntityWriteAccess(user, meta.entityType, meta.entityId);
    if (meta.parentDocumentId) {
      await this.assertNoHoldForVersioning(meta.entityType, meta.entityId);
    }

    const sha256Hash = createHash("sha256").update(file.buffer).digest("hex");
    let versionNo = 1;
    if (meta.parentDocumentId) {
      const parentRes = await this.pool.query<{ version_no: number }>(
        "SELECT version_no FROM document WHERE id = $1 LIMIT 1",
        [meta.parentDocumentId],
      );
      if (parentRes.rows[0]) {
        versionNo = parentRes.rows[0].version_no + 1;
      }
    }

    const safeName = sanitizeFilename(file.originalname);
    const storageKey = `${randomUUID()}_${safeName}`;
    const fullPath = this.safeStoragePath(storageKey);
    writeFileSync(fullPath, file.buffer, { mode: 0o600 });

    const { rows } = await this.pool.query(
      `INSERT INTO document
         (owner_institution_id, entity_type, entity_id, category, original_filename, storage_key,
          mime_type, size_bytes, sha256_hash, version_no, parent_document_id, uploaded_by_user_id, classification, scan_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'VERIFIED')
       RETURNING *`,
      [
        user.institutionId,
        meta.entityType.toUpperCase(),
        meta.entityId,
        meta.category.trim(),
        file.originalname.slice(0, 250),
        storageKey,
        file.mimetype,
        file.size,
        sha256Hash,
        versionNo,
        meta.parentDocumentId || null,
        user.sub,
        meta.classification || "CONFIDENTIAL",
      ],
    );

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "DOCUMENT_UPLOADED",
      entityType: "document",
      entityId: rows[0].id,
      detail: `${safeName} v${versionNo} (${file.mimetype}, ${file.size} bytes, sha256:${sha256Hash.slice(0, 12)})`,
      correlationId,
    });

    return mapDocument(rows[0]);
  }

  async list(
    user: NgelpPrincipal,
    query: { entityType?: string; entityId?: string; search?: string; page?: number; size?: number },
  ) {
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const instName = await this.institutionName(user.institutionId);

    const conditions: string[] = [this.visibilityConditionSql()];
    const values: unknown[] = [isGlobal, user.institutionId, instName];

    if (query.entityType) {
      values.push(query.entityType.toUpperCase());
      conditions.push(`d.entity_type = $${values.length}`);
    }
    if (query.entityId) {
      values.push(query.entityId);
      conditions.push(`d.entity_id::text = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(d.original_filename) LIKE $${values.length} OR lower(d.category) LIKE $${values.length})`,
      );
    }

    const limit = Math.min(Math.max(query.size ?? 50, 1), 200);
    const offset = Math.max(query.page ?? 0, 0) * limit;

    const { rows } = await this.pool.query(
      `SELECT d.*, u.email AS uploaded_by_email, u.full_name AS uploaded_by_name
       FROM document d
       LEFT JOIN platform_user u ON u.id = d.uploaded_by_user_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY d.created_at DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset],
    );

    return {
      content: rows.map(mapDocument),
      totalElements: rows.length,
    };
  }

  async download(user: NgelpPrincipal, documentId: string, correlationId?: string) {
    if (!UUID_REGEX.test(documentId)) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Document not found." });
    }
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const instName = await this.institutionName(user.institutionId);
    const { rows } = await this.pool.query(
      `SELECT d.* FROM document d
       WHERE d.id = $4
         AND ${this.visibilityConditionSql()}
       LIMIT 1`,
      [isGlobal, user.institutionId, instName, documentId],
    );
    const doc = rows[0];
    if (!doc) {
      throw new ForbiddenException({
        code: "DOCUMENT_ACCESS_DENIED",
        detail: "Document does not exist or is outside your institutional scope.",
      });
    }

    const filePath = this.safeStoragePath(String(doc.storage_key ?? ""));
    if (!existsSync(filePath)) {
      throw new NotFoundException({
        code: "FILE_MISSING_IN_STORAGE",
        detail: "Document binary is unavailable in private storage.",
      });
    }

    const buffer = readFileSync(filePath);
    const actualHash = createHash("sha256").update(buffer).digest("hex");
    if (actualHash !== doc.sha256_hash) {
      throw new ForbiddenException({
        code: "INTEGRITY_CHECK_FAILED",
        detail: "Document integrity verification failed.",
      });
    }

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "DOCUMENT_DOWNLOADED",
      entityType: "document",
      entityId: doc.id,
      detail: `Downloaded ${doc.original_filename} v${doc.version_no}`,
      correlationId,
    });

    return {
      filename: doc.original_filename as string,
      mimeType: doc.mime_type as string,
      sha256Hash: doc.sha256_hash as string,
      buffer,
    };
  }

  async verifyIntegrity(
    user: NgelpPrincipal,
    documentId: string,
    correlationId?: string,
  ): Promise<{
    intact: boolean;
    expectedHash: string;
    actualHash: string | null;
    status: string;
  }> {
    if (!UUID_REGEX.test(documentId)) {
      throw new NotFoundException({ code: "NOT_FOUND", detail: "Document not found." });
    }
    const isGlobal = user.role === "PLATFORM_OPERATOR" || user.role === "REGULATOR";
    const instName = await this.institutionName(user.institutionId);
    const { rows } = await this.pool.query(
      `SELECT d.* FROM document d
       WHERE d.id = $4 AND ${this.visibilityConditionSql()}
       LIMIT 1`,
      [isGlobal, user.institutionId, instName, documentId],
    );
    const doc = rows[0];
    if (!doc) {
      throw new ForbiddenException({
        code: "DOCUMENT_ACCESS_DENIED",
        detail: "Document does not exist or is outside your institutional scope.",
      });
    }
    const filePath = this.safeStoragePath(String(doc.storage_key ?? ""));
    if (!existsSync(filePath)) {
      return {
        intact: false,
        expectedHash: String(doc.sha256_hash),
        actualHash: null,
        status: "FILE_MISSING_IN_STORAGE",
      };
    }
    const buffer = readFileSync(filePath);
    const actualHash = createHash("sha256").update(buffer).digest("hex");
    const intact = actualHash === doc.sha256_hash;
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "DOCUMENT_INTEGRITY_VERIFIED",
      entityType: "document",
      entityId: doc.id,
      detail: intact ? "Integrity verified" : "Integrity check failed",
      resultingState: intact ? "INTACT" : "TAMPERED",
      correlationId,
    });
    return {
      intact,
      expectedHash: String(doc.sha256_hash),
      actualHash,
      status: intact ? "INTACT" : "HASH_MISMATCH",
    };
  }

  private async assertEntityWriteAccess(
    user: NgelpPrincipal,
    entityType: string,
    entityId: string,
  ): Promise<void> {
    if (user.role === "REGULATOR") {
      throw new ForbiddenException({
        code: "READ_ONLY_ROLE",
        detail: "Regulator accounts have read-only access.",
      });
    }
    const upper = entityType.toUpperCase();
    if (!ALLOWED_ENTITY_TYPES.has(upper)) {
      throw new BadRequestException({
        code: "INVALID_ENTITY_TYPE",
        detail: "Supported document entity types: APPLICATION, GUARANTEE, CLAIM, DISPUTE, ONBOARDING.",
      });
    }
    if (!entityId || !UUID_REGEX.test(entityId)) {
      throw new BadRequestException({
        code: "INVALID_ENTITY_ID",
        detail: "Target entityId must be a valid UUID.",
      });
    }

    const instName = await this.institutionName(user.institutionId);

    if (upper === "APPLICATION") {
      const { rows } = await this.pool.query(
        `SELECT id FROM guarantee_application
         WHERE id = $1
           AND ($2 = 'PLATFORM_OPERATOR' OR applicant_institution_id = $3 OR issuer_institution_id = $3)
         LIMIT 1`,
        [entityId, user.role, user.institutionId],
      );
      if (!rows[0]) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          detail: "Cannot attach documents to an application outside your institution.",
        });
      }
      return;
    }
    if (upper === "GUARANTEE") {
      const { rows } = await this.pool.query(
        `SELECT id FROM guarantee
         WHERE id = $1
           AND ($2 = 'PLATFORM_OPERATOR'
                OR applicant_institution_id = $3
                OR issuer_institution_id = $3
                OR beneficiary_institution_id = $3
                OR ($4::text IS NOT NULL AND lower(beneficiary_name) = lower($4)))
         LIMIT 1`,
        [entityId, user.role, user.institutionId, instName],
      );
      if (!rows[0]) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          detail: "Cannot attach documents to a guarantee outside your institution.",
        });
      }
      return;
    }
    if (upper === "CLAIM") {
      const { rows } = await this.pool.query(
        `SELECT c.id FROM claim c
         JOIN guarantee g ON g.id = c.guarantee_id
         WHERE c.id = $1
           AND ($2 = 'PLATFORM_OPERATOR'
                OR g.applicant_institution_id = $3
                OR g.issuer_institution_id = $3
                OR g.beneficiary_institution_id = $3
                OR c.claimant_institution_id = $3
                OR ($4::text IS NOT NULL AND lower(g.beneficiary_name) = lower($4)))
         LIMIT 1`,
        [entityId, user.role, user.institutionId, instName],
      );
      if (!rows[0]) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          detail: "Cannot attach documents to a claim outside your institution.",
        });
      }
      return;
    }
    if (upper === "DISPUTE") {
      const { rows } = await this.pool.query(
        `SELECT d.id FROM dispute d
         JOIN guarantee g ON g.id = d.guarantee_id
         WHERE d.id = $1
           AND ($2 = 'PLATFORM_OPERATOR'
                OR g.applicant_institution_id = $3
                OR g.issuer_institution_id = $3
                OR g.beneficiary_institution_id = $3
                OR ($4::text IS NOT NULL AND lower(g.beneficiary_name) = lower($4)))
         LIMIT 1`,
        [entityId, user.role, user.institutionId, instName],
      );
      if (!rows[0]) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          detail: "Cannot attach documents to a dispute outside your institution.",
        });
      }
      return;
    }
    if (upper === "ONBOARDING") {
      if (user.role !== "PLATFORM_OPERATOR" && entityId !== user.institutionId) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          detail: "Cannot attach onboarding documents for another institution.",
        });
      }
    }
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapDocument(row: any) {
  return {
    id: row.id,
    ownerInstitutionId: row.owner_institution_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    category: row.category,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    sha256Hash: row.sha256_hash,
    versionNo: Number(row.version_no),
    parentDocumentId: row.parent_document_id,
    classification: row.classification,
    scanStatus: row.scan_status,
    uploadedByEmail: row.uploaded_by_email ?? null,
    uploadedByName: row.uploaded_by_name ?? null,
    createdAt: row.created_at,
  };
}
