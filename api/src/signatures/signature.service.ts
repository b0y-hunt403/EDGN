import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Pool, PoolClient } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import {
  CancelSigningRequestDto,
  CreateSigningRequestDto,
  RegisterCertificateDto,
  RevokeCertificateDto,
  SignatureRequestQueryDto,
  SignRequestDto,
  SubmitSignatureDto,
  UpdateCertificateStatusDto,
} from "./signature.dto";
import { resolveSignatureProvider } from "./signature-provider";

const GLOBAL_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
]);

const READ_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
  "INSTITUTION_ADMIN",
  "BRANCH_MANAGER",
  "ISSUER_APPROVER",
  "ISSUER_SIGNATORY",
  "ISSUER_CHECKER",
]);

const SIGN_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "ISSUER_APPROVER",
  "ISSUER_SIGNATORY",
]);

const CERT_MANAGE_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "INSTITUTION_ADMIN",
  "BRANCH_MANAGER",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH_REGEX = /^[0-9a-f]{64}$/i;

interface CertificateRow {
  id: string;
  institution_id: string;
  branch_id: string | null;
  subject_dn: string;
  serial_number: string;
  issuer_dn: string | null;
  fingerprint_sha256: string;
  valid_from: string | null;
  valid_to: string | null;
  status: string;
  certificate_type: string;
  algorithm: string | null;
  signing_identity: string | null;
  renewal_of_certificate_id: string | null;
  activated_at: string | null;
  status_changed_at: string | null;
  provider_name: string;
  provider_mode: string;
  certificate_pem: string | null;
  created_by_user_id: string;
  revoked_at: string | null;
  revoked_by_user_id: string | null;
  revocation_reason: string | null;
  created_at: string;
  updated_at: string;
  institution_name?: string | null;
  branch_name?: string | null;
}

interface SigningRequestRow {
  id: string;
  reference: string;
  institution_id: string;
  entity_type: string;
  entity_id: string;
  document_id: string | null;
  document_hash: string;
  signature_purpose: string;
  provider_mode: string;
  provider_name: string | null;
  status: string;
  requested_by_user_id: string;
  requested_at: string;
  certificate_id: string | null;
  signature_format: string | null;
  signature_value: string | null;
  signature_reference: string | null;
  signer_name: string | null;
  signed_at: string | null;
  failure_reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  institution_name?: string | null;
  requested_by_name?: string | null;
  certificate_subject?: string | null;
}

function deriveCertificateStatus(row: CertificateRow): string {
  if (row.status !== "ACTIVE" && row.status !== "EXPIRING_SOON") return row.status;
  if (row.valid_from) {
    const starts = new Date(row.valid_from).getTime();
    if (!Number.isNaN(starts) && starts > Date.now()) {
      return "PENDING_REGISTRATION";
    }
  }
  if (!row.valid_to) return row.status;
  const expires = new Date(row.valid_to).getTime();
  if (Number.isNaN(expires)) return row.status;
  if (expires <= Date.now()) return "EXPIRED";
  if (expires - Date.now() <= 30 * 24 * 60 * 60 * 1000) return "EXPIRING_SOON";
  return "ACTIVE";
}

function mapCertificate(row: CertificateRow) {
  const status = deriveCertificateStatus(row);
  return {
    id: row.id,
    institutionId: row.institution_id,
    institutionName: row.institution_name ?? null,
    branchId: row.branch_id,
    branchName: row.branch_name ?? null,
    subjectDn: row.subject_dn,
    serialNumber: row.serial_number,
    issuerDn: row.issuer_dn,
    fingerprintSha256: row.fingerprint_sha256,
    validFrom: row.valid_from,
    validTo: row.valid_to,
    status,
    certificateType: row.certificate_type ?? "SIGNING",
    algorithm: row.algorithm,
    signingIdentity: row.signing_identity,
    renewalOfCertificateId: row.renewal_of_certificate_id,
    activatedAt: row.activated_at,
    providerName: row.provider_name,
    providerMode: row.provider_mode,
    hasCertificatePem: Boolean(row.certificate_pem),
    revokedAt: row.revoked_at,
    revocationReason: row.revocation_reason,
    expiringSoon: status === "EXPIRING_SOON",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRequest(row: SigningRequestRow) {
  return {
    id: row.id,
    reference: row.reference,
    institutionId: row.institution_id,
    institutionName: row.institution_name ?? null,
    entityType: row.entity_type,
    entityId: row.entity_id,
    documentId: row.document_id,
    documentHash: row.document_hash,
    signaturePurpose: row.signature_purpose,
    providerMode: row.provider_mode,
    providerName: row.provider_name,
    status: row.status,
    requestedByUserId: row.requested_by_user_id,
    requestedByName: row.requested_by_name ?? null,
    requestedAt: row.requested_at,
    certificateId: row.certificate_id,
    certificateSubject: row.certificate_subject ?? null,
    signatureFormat: row.signature_format,
    signatureReference: row.signature_reference,
    signerName: row.signer_name,
    signedAt: row.signed_at,
    failureReason: row.failure_reason,
    metadata: row.metadata,
    isProductionSignature:
      row.provider_mode === "PRODUCTION" &&
      Boolean(row.signature_format) &&
      row.signature_format !== "SANDBOX_HMAC_SHA256",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const REQUEST_SELECT = `
  SELECT sr.*, i.legal_name AS institution_name,
         u.full_name AS requested_by_name,
         sc.subject_dn AS certificate_subject
  FROM signing_request sr
  JOIN institution i ON i.id = sr.institution_id
  LEFT JOIN platform_user u ON u.id = sr.requested_by_user_id
  LEFT JOIN signing_certificate sc ON sc.id = sr.certificate_id
`;

@Injectable()
export class SignatureService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly config: ConfigService,
  ) {}

  private assertRole(user: NgelpPrincipal, allowed: Set<string>, detail: string): void {
    if (!allowed.has(user.role)) {
      throw new ForbiddenException({ code: "FORBIDDEN", detail });
    }
  }

  private scope(user: NgelpPrincipal): { global: boolean; institutionId: string | null } {
    const global = GLOBAL_ROLES.has(user.role);
    if (!global && !user.institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An institution context is required.",
      });
    }
    return { global, institutionId: user.institutionId };
  }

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

  async listCertificates(user: NgelpPrincipal, branchId?: string) {
    this.assertRole(user, READ_ROLES, "Certificate access is restricted.");
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    let branchFilter = "";
    if (branchId?.trim()) {
      if (!UUID_REGEX.test(branchId.trim())) {
        throw new BadRequestException({
          code: "INVALID_BRANCH_ID",
          detail: "A valid branch id is required.",
        });
      }
      values.push(branchId.trim());
      branchFilter = `AND sc.branch_id = $${values.length}`;
    }
    const { rows } = await this.pool.query<CertificateRow>(
      `SELECT sc.*, i.legal_name AS institution_name, b.name AS branch_name
       FROM signing_certificate sc
       JOIN institution i ON i.id = sc.institution_id
       LEFT JOIN institution_branch b ON b.id = sc.branch_id
       WHERE ($1::boolean OR sc.institution_id = $2) ${branchFilter}
       ORDER BY sc.created_at DESC`,
      values,
    );
    return { content: rows.map(mapCertificate), totalElements: rows.length };
  }

  async registerCertificate(
    user: NgelpPrincipal,
    input: RegisterCertificateDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      CERT_MANAGE_ROLES,
      "You cannot register a signing certificate.",
    );
    const { global, institutionId } = this.scope(user);
    const targetInstitutionId = global
      ? input.institutionId ?? null
      : institutionId;
    if (!targetInstitutionId || !UUID_REGEX.test(targetInstitutionId)) {
      throw new BadRequestException({
        code: "INSTITUTION_REQUIRED",
        detail: "A valid institution is required.",
      });
    }
    const fingerprint = input.fingerprintSha256
      .replace(/[^0-9a-f]/gi, "")
      .toLowerCase();
    if (!HASH_REGEX.test(fingerprint)) {
      throw new BadRequestException({
        code: "INVALID_FINGERPRINT",
        detail: "fingerprintSha256 must be a 64-character SHA-256 hex digest.",
      });
    }
    const institution = await this.pool.query(
      "SELECT id FROM institution WHERE id = $1 LIMIT 1",
      [targetInstitutionId],
    );
    if (!institution.rows[0]) {
      throw new NotFoundException({
        code: "INSTITUTION_NOT_FOUND",
        detail: "Institution not found.",
      });
    }
    if (input.branchId) {
      if (!UUID_REGEX.test(input.branchId)) {
        throw new BadRequestException({
          code: "INVALID_BRANCH_ID",
          detail: "A valid branch id is required.",
        });
      }
      const branch = await this.pool.query(
        "SELECT id FROM institution_branch WHERE id = $1 AND institution_id = $2 LIMIT 1",
        [input.branchId, targetInstitutionId],
      );
      if (!branch.rows[0]) {
        throw new NotFoundException({
          code: "BRANCH_NOT_FOUND",
          detail: "Branch not found within the institution.",
        });
      }
    }
    if (input.renewalOfCertificateId) {
      const previous = await this.loadCertificate(user, input.renewalOfCertificateId);
      if (previous.institution_id !== targetInstitutionId) {
        throw new ForbiddenException({
          code: "CERTIFICATE_SCOPE_MISMATCH",
          detail: "The certificate being renewed belongs to another institution.",
        });
      }
    }
    const now = Date.now();
    const validTo = input.validTo ? new Date(input.validTo).getTime() : null;
    let status = "ACTIVE";
    if (validTo != null && !Number.isNaN(validTo)) {
      if (validTo <= now) status = "EXPIRED";
      else if (validTo - now <= 30 * 24 * 60 * 60 * 1000) status = "EXPIRING_SOON";
    }
    const { rows } = await this.pool.query<CertificateRow>(
      `INSERT INTO signing_certificate
         (institution_id, branch_id, subject_dn, serial_number, issuer_dn, fingerprint_sha256,
          valid_from, valid_to, status, certificate_type, algorithm, signing_identity,
          renewal_of_certificate_id, activated_at, status_changed_at, provider_name,
          provider_mode, certificate_pem, created_by_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now(),$15,$16,$17,$18)
       ON CONFLICT (institution_id, fingerprint_sha256) DO UPDATE SET
         branch_id = EXCLUDED.branch_id,
         subject_dn = EXCLUDED.subject_dn,
         serial_number = EXCLUDED.serial_number,
         issuer_dn = EXCLUDED.issuer_dn,
         valid_from = EXCLUDED.valid_from,
         valid_to = EXCLUDED.valid_to,
         certificate_type = EXCLUDED.certificate_type,
         algorithm = EXCLUDED.algorithm,
         signing_identity = EXCLUDED.signing_identity,
         provider_name = EXCLUDED.provider_name,
         provider_mode = EXCLUDED.provider_mode,
         status_changed_at = now(),
         updated_at = now()
       RETURNING *`,
      [
        targetInstitutionId,
        input.branchId ?? null,
        input.subjectDn.trim(),
        input.serialNumber.trim(),
        input.issuerDn?.trim() || null,
        fingerprint,
        input.validFrom ?? null,
        input.validTo ?? null,
        status,
        input.certificateType ?? "SIGNING",
        input.algorithm?.trim() || null,
        input.signingIdentity?.trim() || null,
        input.renewalOfCertificateId ?? null,
        status === "EXPIRED" ? null : new Date().toISOString(),
        input.providerName.trim(),
        input.providerMode ?? "MANUAL",
        input.certificatePem?.trim() || null,
        user.sub,
      ],
    );
    if (input.renewalOfCertificateId) {
      await this.pool.query(
        `UPDATE signing_certificate
         SET status = 'REPLACED', status_changed_at = now(), updated_at = now()
         WHERE id = $1 AND status <> 'REVOKED'`,
        [input.renewalOfCertificateId],
      );
    }
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: targetInstitutionId,
      action: input.renewalOfCertificateId
        ? "SIGNING_CERTIFICATE_RENEWED"
        : "SIGNING_CERTIFICATE_REGISTERED",
      entityType: "signing_certificate",
      entityId: rows[0].id,
      detail: `${input.subjectDn.trim()} (${fingerprint.slice(0, 12)}…)${input.branchId ? ` branch ${input.branchId}` : ""}`,
      resultingState: status,
      correlationId,
    });
    return mapCertificate(rows[0]);
  }

  async revokeCertificate(
    user: NgelpPrincipal,
    certificateId: string,
    input: RevokeCertificateDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      CERT_MANAGE_ROLES,
      "You cannot revoke a signing certificate.",
    );
    const certificate = await this.loadCertificate(user, certificateId);
    if (certificate.status === "REVOKED") {
      throw new ConflictException({
        code: "CERTIFICATE_ALREADY_REVOKED",
        detail: "The certificate is already revoked.",
      });
    }
    const { rows } = await this.pool.query<CertificateRow>(
      `UPDATE signing_certificate
       SET status = 'REVOKED', revoked_at = now(), revoked_by_user_id = $2,
           revocation_reason = $3, status_changed_at = now(), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [certificate.id, user.sub, input.reason.trim()],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: certificate.institution_id,
      action: "SIGNING_CERTIFICATE_REVOKED",
      entityType: "signing_certificate",
      entityId: certificate.id,
      detail: input.reason.trim(),
      previousState: certificate.status,
      resultingState: "REVOKED",
      correlationId,
    });
    return mapCertificate(rows[0]);
  }

  async getProviderStatus(user: NgelpPrincipal) {
    this.assertRole(user, READ_ROLES, "Certificate provider access is restricted.");
    const { global, institutionId } = this.scope(user);
    const provider =
      !global && institutionId
        ? await this.resolveProviderMode(institutionId)
        : { mode: "MANUAL" as const, name: "External Manual Signature" };
    return {
      configuredMode: provider.mode,
      providerName: provider.name,
      insaPkiIntegration: {
        adapterReady: true,
        liveConnected: false,
        status: "NOT_CONFIGURED",
        crlOcspSupported: true,
        crlOcspLiveAvailable: false,
        notice:
          "Adapter boundary is ready for INSA PKI / National CA integration. No live INSA CA, HSM, CRL, or OCSP credentials/endpoints are configured in this environment.",
      },
      privateKeyPolicy:
        "Private keys are never accepted, stored, or downloadable through NGELP.",
    };
  }

  async getCertificate(user: NgelpPrincipal, certificateId: string) {
    this.assertRole(user, READ_ROLES, "Certificate access is restricted.");
    const certificate = await this.loadCertificate(user, certificateId);
    const [history, auditRows] = await Promise.all([
      this.pool.query<CertificateRow>(
        `SELECT sc.*, i.legal_name AS institution_name, b.name AS branch_name
         FROM signing_certificate sc
         JOIN institution i ON i.id = sc.institution_id
         LEFT JOIN institution_branch b ON b.id = sc.branch_id
         WHERE sc.institution_id = $1
           AND (sc.id = $2 OR sc.id = $3 OR sc.renewal_of_certificate_id = $2)
         ORDER BY sc.created_at DESC`,
        [certificate.institution_id, certificate.id, certificate.renewal_of_certificate_id],
      ),
      this.pool.query(
        `SELECT id, action, actor_email, detail, previous_state, resulting_state, created_at
         FROM audit_event
         WHERE entity_type = 'signing_certificate' AND entity_id = $1
         ORDER BY created_at DESC LIMIT 50`,
        [certificate.id],
      ),
    ]);
    return {
      ...mapCertificate(certificate),
      renewalChain: history.rows.map(mapCertificate),
      auditHistory: auditRows.rows,
    };
  }

  async updateCertificateStatus(
    user: NgelpPrincipal,
    certificateId: string,
    input: UpdateCertificateStatusDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      CERT_MANAGE_ROLES,
      "You cannot update signing certificate status.",
    );
    const certificate = await this.loadCertificate(user, certificateId);
    if (certificate.status === "REVOKED" || certificate.status === "REPLACED") {
      throw new ConflictException({
        code: "CERTIFICATE_TERMINAL",
        detail: `A ${certificate.status} certificate cannot be reactivated or altered.`,
      });
    }
    const { rows } = await this.pool.query<CertificateRow>(
      `UPDATE signing_certificate
       SET status = $2, status_changed_at = now(), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [certificate.id, input.status],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: certificate.institution_id,
      action: "SIGNING_CERTIFICATE_STATUS_CHANGED",
      entityType: "signing_certificate",
      entityId: certificate.id,
      detail: `${certificate.status} -> ${input.status}: ${input.reason.trim()}`,
      previousState: certificate.status,
      resultingState: input.status,
      correlationId,
    });
    return mapCertificate(rows[0]);
  }

  async validateCertificate(
    user: NgelpPrincipal,
    certificateId: string,
    correlationId?: string,
  ) {
    this.assertRole(user, READ_ROLES, "Certificate validation access is restricted.");
    const certificate = await this.loadCertificate(user, certificateId);
    const derived = deriveCertificateStatus(certificate);
    const providerMode = (certificate.provider_mode || "MANUAL").toUpperCase();
    const isLocallyValid = derived === "ACTIVE" || derived === "EXPIRING_SOON";
    const revocationCheck =
      certificate.status === "REVOKED"
        ? "REVOKED_LOCALLY"
        : providerMode === "SANDBOX"
          ? "SANDBOX_VALIDITY_CHECK_ONLY"
          : "UNAVAILABLE_LIVE_INSA_CRL_OCSP_NOT_CONFIGURED";

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: certificate.institution_id,
      action: "SIGNING_CERTIFICATE_VALIDATED",
      entityType: "signing_certificate",
      entityId: certificate.id,
      detail: `Derived status ${derived}; revocation check: ${revocationCheck}`,
      resultingState: derived,
      correlationId,
    });

    return {
      certificateId: certificate.id,
      derivedStatus: derived,
      usableForSigning: isLocallyValid,
      expiringSoon: derived === "EXPIRING_SOON",
      providerMode,
      revocationCheck,
      chainValidation:
        providerMode === "SANDBOX"
          ? "SANDBOX_METADATA_ONLY"
          : "UNAVAILABLE_NO_INSA_CA_CHAIN_CONFIGURED",
      checkedAt: new Date().toISOString(),
    };
  }

  async listRequests(user: NgelpPrincipal, query: SignatureRequestQueryDto = {}) {
    this.assertRole(user, READ_ROLES, "Signature request access is restricted.");
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    const conditions = ["($1::boolean OR sr.institution_id = $2)"];
    if (query.status) {
      values.push(query.status.toUpperCase());
      conditions.push(`sr.status = $${values.length}`);
    }
    if (query.entityType) {
      values.push(query.entityType.toUpperCase());
      conditions.push(`sr.entity_type = $${values.length}`);
    }
    const page = Math.max(0, Number(query.page ?? 0) || 0);
    const size = Math.min(200, Math.max(1, Number(query.size ?? 50) || 50));
    values.push(size, page * size);
    const { rows } = await this.pool.query<SigningRequestRow>(
      `${REQUEST_SELECT}
       WHERE ${conditions.join(" AND ")}
       ORDER BY sr.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return { content: rows.map(mapRequest), totalElements: rows.length, page, size };
  }

  async getRequest(user: NgelpPrincipal, id: string) {
    this.assertRole(user, READ_ROLES, "Signature request access is restricted.");
    const request = await this.loadRequest(user, id);
    const evidence = await this.pool.query(
      `SELECT id, evidence_type, reference, document_hash, signature_format,
              is_production, signer_name, certificate_serial, recorded_by_user_id,
              metadata, created_at
       FROM signature_evidence WHERE signing_request_id = $1 ORDER BY created_at ASC`,
      [request.id],
    );
    return { ...mapRequest(request), evidence: evidence.rows };
  }

  async createRequest(
    user: NgelpPrincipal,
    input: CreateSigningRequestDto,
    correlationId?: string,
  ) {
    this.assertRole(user, SIGN_ROLES, "You cannot request a signature.");
    const { global, institutionId } = this.scope(user);
    if (!UUID_REGEX.test(input.entityId)) {
      throw new BadRequestException({
        code: "INVALID_ENTITY_ID",
        detail: "A valid entity id is required.",
      });
    }
    const entity = await this.resolveEntity(
      user,
      global,
      institutionId,
      input.entityType,
      input.entityId,
    );

    let documentId = input.documentId ?? entity.documentId;
    let documentHash = input.documentHash?.trim().toLowerCase() ?? null;
    if (documentId) {
      if (!UUID_REGEX.test(documentId)) {
        throw new BadRequestException({
          code: "INVALID_DOCUMENT_ID",
          detail: "A valid document id is required.",
        });
      }
      const doc = await this.pool.query<{
        sha256_hash: string;
        owner_institution_id: string | null;
      }>(
        "SELECT sha256_hash, owner_institution_id FROM document WHERE id = $1 LIMIT 1",
        [documentId],
      );
      if (!doc.rows[0]) {
        throw new BadRequestException({
          code: "DOCUMENT_NOT_FOUND",
          detail: "The document to be signed was not found.",
        });
      }
      if (documentHash && documentHash !== doc.rows[0].sha256_hash.toLowerCase()) {
        throw new ConflictException({
          code: "DOCUMENT_HASH_MISMATCH",
          detail: "The supplied hash does not match the stored document.",
        });
      }
      documentHash = doc.rows[0].sha256_hash.toLowerCase();
    }
    if (!documentHash || !HASH_REGEX.test(documentHash)) {
      throw new BadRequestException({
        code: "DOCUMENT_HASH_REQUIRED",
        detail: "Provide a document or a valid SHA-256 document hash.",
      });
    }

    if (input.certificateId) {
      const certificate = await this.loadCertificate(user, input.certificateId);
      if (certificate.institution_id !== entity.institutionId) {
        throw new ForbiddenException({
          code: "CERTIFICATE_SCOPE_MISMATCH",
          detail: "The certificate belongs to another institution.",
        });
      }
      if (!["ACTIVE", "EXPIRING_SOON"].includes(deriveCertificateStatus(certificate))) {
        throw new ConflictException({
          code: "CERTIFICATE_NOT_ACTIVE",
          detail: `The certificate is ${deriveCertificateStatus(certificate)}.`,
        });
      }
    }

    const provider = await this.resolveProviderMode(entity.institutionId);
    const result = await this.withTransaction(async (client) => {
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_signing_request')::text AS seq",
      );
      const reference = `SIG-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const { rows } = await client.query<SigningRequestRow>(
        `INSERT INTO signing_request
           (reference, institution_id, entity_type, entity_id, document_id, document_hash,
            signature_purpose, provider_mode, provider_name, status,
            requested_by_user_id, certificate_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDING',$10,$11)
         RETURNING *`,
        [
          reference,
          entity.institutionId,
          input.entityType,
          input.entityId,
          documentId ?? null,
          documentHash,
          (input.signaturePurpose ?? "GUARANTEE_ISSUANCE").trim().toUpperCase(),
          provider.mode,
          provider.name,
          user.sub,
          input.certificateId ?? null,
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: entity.institutionId,
          action: "SIGNING_REQUEST_CREATED",
          entityType: "signing_request",
          entityId: rows[0].id,
          detail: `${reference} for ${input.entityType}:${input.entityId} (${provider.mode})`,
          resultingState: "PENDING",
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return this.getRequest(user, result.id);
  }

  async signRequest(
    user: NgelpPrincipal,
    id: string,
    input: SignRequestDto,
    correlationId?: string,
  ) {
    this.assertRole(user, SIGN_ROLES, "You cannot sign this request.");
    const request = await this.loadRequest(user, id);
    this.assertRequestScope(user, request);
    if (!["PENDING", "AWAITING_PROVIDER"].includes(request.status)) {
      throw new ConflictException({
        code: "SIGNING_REQUEST_NOT_PENDING",
        detail: `The request is ${request.status}.`,
      });
    }
    if (request.certificate_id) {
      const certificate = await this.loadCertificate(user, request.certificate_id);
      const status = deriveCertificateStatus(certificate);
      if (!["ACTIVE", "EXPIRING_SOON"].includes(status)) {
        await this.failRequest(
          request,
          user,
          `The signing certificate is ${status}.`,
          correlationId,
        );
        throw new ConflictException({
          code: "CERTIFICATE_NOT_USABLE",
          detail: `The signing certificate is ${status} and cannot be used.`,
        });
      }
    }
    const provider = resolveSignatureProvider(
      request.provider_mode,
      this.config.get<string>("DIGITAL_SIGNATURE_SANDBOX_KEY"),
    );
    if (provider.mode === "PRODUCTION") {
      await this.pool.query(
        `UPDATE signing_request
         SET status = 'AWAITING_PROVIDER', failure_reason = $2, updated_at = now()
         WHERE id = $1`,
        [
          request.id,
          "No production CA/HSM/e-signature provider is configured. Signature was not created.",
        ],
      );
      await this.audit.record({
        actorEmail: user.email,
        actorUserId: user.sub,
        institutionId: request.institution_id,
        action: "SIGNATURE_PROVIDER_UNAVAILABLE",
        entityType: "signing_request",
        entityId: request.id,
        detail: request.reference,
        resultingState: "AWAITING_PROVIDER",
        correlationId,
      });
      throw new ConflictException({
        code: "SIGNATURE_PROVIDER_NOT_CONFIGURED",
        detail:
          "No production CA/HSM/e-signature provider is configured. Record external signature evidence with the submit action instead.",
      });
    }
    if (provider.mode === "MANUAL") {
      throw new ConflictException({
        code: "MANUAL_SIGNATURE_EVIDENCE_REQUIRED",
        detail:
          "This request uses manual signing. Submit the external signature evidence with the submit action.",
      });
    }

    const signed = await provider.sign({
      reference: request.reference,
      documentHash: request.document_hash,
      purpose: request.signature_purpose,
      signerName: input.signerName ?? user.email,
    });
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE signing_request
         SET status = 'SIGNED', signature_format = $2, signature_value = $3,
             signature_reference = $4, signer_name = $5, signed_at = now(),
             provider_name = $6, failure_reason = NULL, updated_at = now()
         WHERE id = $1`,
        [
          request.id,
          signed.signatureFormat,
          signed.signatureValue,
          signed.signatureReference,
          signed.signerName,
          provider.name,
        ],
      );
      await client.query(
        `INSERT INTO signature_evidence
           (signing_request_id, evidence_type, reference, document_hash,
            signature_format, is_production, signer_name, recorded_by_user_id, metadata)
         VALUES ($1,'SANDBOX_SIGNATURE',$2,$3,$4,FALSE,$5,$6,$7::jsonb)`,
        [
          request.id,
          signed.signatureReference,
          request.document_hash,
          signed.signatureFormat,
          signed.signerName,
          user.sub,
          JSON.stringify({ note: signed.note, provider: provider.name }),
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: request.institution_id,
          action: "SIGNATURE_SANDBOX_CREATED",
          entityType: "signing_request",
          entityId: request.id,
          detail: `${request.reference} signed with ${signed.signatureFormat} (not production)`,
          previousState: request.status,
          resultingState: "SIGNED",
          correlationId,
        },
        client,
      );
    });
    await this.notifications.emitForInstitution(request.institution_id, {
      category: "security",
      title: "Sandbox signature created",
      message: `${request.reference} was signed with the sandbox adapter. This is not a production signature.`,
      href: "/bank/signatures",
      entityType: "signing_request",
      entityId: request.id,
    });
    return this.getRequest(user, request.id);
  }

  async submitSignature(
    user: NgelpPrincipal,
    id: string,
    input: SubmitSignatureDto,
    correlationId?: string,
  ) {
    this.assertRole(user, SIGN_ROLES, "You cannot submit a signature.");
    const request = await this.loadRequest(user, id);
    this.assertRequestScope(user, request);
    if (!["PENDING", "AWAITING_PROVIDER"].includes(request.status)) {
      throw new ConflictException({
        code: "SIGNING_REQUEST_NOT_PENDING",
        detail: `The request is ${request.status}.`,
      });
    }
    if (request.provider_mode === "SANDBOX") {
      throw new ConflictException({
        code: "USE_SANDBOX_SIGNING_ACTION",
        detail: "This request is configured for the sandbox signer.",
      });
    }
    let certificateSerial: string | null = null;
    if (input.certificateId) {
      const certificate = await this.loadCertificate(user, input.certificateId);
      if (certificate.institution_id !== request.institution_id) {
        throw new ForbiddenException({
          code: "CERTIFICATE_SCOPE_MISMATCH",
          detail: "The certificate belongs to another institution.",
        });
      }
      if (!["ACTIVE", "EXPIRING_SOON"].includes(deriveCertificateStatus(certificate))) {
        throw new ConflictException({
          code: "CERTIFICATE_NOT_ACTIVE",
          detail: `The certificate is ${deriveCertificateStatus(certificate)}.`,
        });
      }
      certificateSerial = certificate.serial_number;
    }
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE signing_request
         SET status = 'SIGNED', signature_format = $2, signature_value = $3,
             signature_reference = $4, signer_name = $5, signed_at = now(),
             certificate_id = COALESCE($6, certificate_id), failure_reason = NULL,
             updated_at = now()
         WHERE id = $1`,
        [
          request.id,
          (input.signatureFormat ?? "EXTERNAL_UNSPECIFIED").trim().toUpperCase(),
          input.signatureValue.trim(),
          input.evidenceReference.trim(),
          input.signerName.trim(),
          input.certificateId ?? null,
        ],
      );
      await client.query(
        `INSERT INTO signature_evidence
           (signing_request_id, evidence_type, reference, document_hash,
            signature_format, is_production, signer_name, certificate_serial,
            recorded_by_user_id, metadata)
         VALUES ($1,'EXTERNAL_MANUAL_SIGNATURE',$2,$3,$4,FALSE,$5,$6,$7,$8::jsonb)`,
        [
          request.id,
          input.evidenceReference.trim(),
          request.document_hash,
          (input.signatureFormat ?? "EXTERNAL_UNSPECIFIED").trim().toUpperCase(),
          input.signerName.trim(),
          certificateSerial,
          user.sub,
          JSON.stringify({
            declaredProduction: Boolean(input.isProduction),
            platformCryptographicValidation: "NOT_PERFORMED",
            note: "External signature evidence recorded manually. The platform verified the document digest only; it did not validate the foreign PKI.",
          }),
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: request.institution_id,
          action: "EXTERNAL_SIGNATURE_EVIDENCE_RECORDED",
          entityType: "signing_request",
          entityId: request.id,
          detail: `${request.reference}: ${input.evidenceReference.trim()}`,
          previousState: request.status,
          resultingState: "SIGNED",
          correlationId,
        },
        client,
      );
    });
    return this.getRequest(user, request.id);
  }

  async verifyRequest(
    user: NgelpPrincipal,
    id: string,
    correlationId?: string,
  ) {
    this.assertRole(user, READ_ROLES, "You cannot verify a signature.");
    const request = await this.loadRequest(user, id);
    this.assertRequestScope(user, request);
    if (request.status !== "SIGNED") {
      throw new ConflictException({
        code: "SIGNING_REQUEST_NOT_SIGNED",
        detail: `The request is ${request.status}.`,
      });
    }
    if (request.document_id) {
      const doc = await this.pool.query<{ sha256_hash: string }>(
        "SELECT sha256_hash FROM document WHERE id = $1 LIMIT 1",
        [request.document_id],
      );
      if (!doc.rows[0]) {
        await this.failRequest(
          request,
          user,
          "The signed document no longer exists.",
          correlationId,
        );
        throw new ConflictException({
          code: "SIGNED_DOCUMENT_MISSING",
          detail: "The signed document no longer exists.",
        });
      }
      if (doc.rows[0].sha256_hash.toLowerCase() !== request.document_hash.toLowerCase()) {
        await this.failRequest(
          request,
          user,
          "The document digest changed after the signature request was created.",
          correlationId,
        );
        throw new ConflictException({
          code: "SIGNED_DOCUMENT_HASH_MISMATCH",
          detail: "The document digest changed after the signature request was created.",
        });
      }
    }
    if (request.certificate_id) {
      const certificate = await this.loadCertificate(user, request.certificate_id);
      const certificateStatus = deriveCertificateStatus(certificate);
      if (!["ACTIVE", "EXPIRING_SOON"].includes(certificateStatus)) {
        throw new ConflictException({
          code: "CERTIFICATE_NOT_ACTIVE",
          detail: `The signing certificate is ${certificateStatus}.`,
        });
      }
    }
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE signing_request SET status = 'VERIFIED', updated_at = now() WHERE id = $1`,
        [request.id],
      );
      await client.query(
        `INSERT INTO signature_evidence
           (signing_request_id, evidence_type, reference, document_hash,
            signature_format, is_production, signer_name, certificate_serial,
            recorded_by_user_id, metadata)
         SELECT $1,'INTEGRITY_VERIFICATION',$2,$3,$4,FALSE,$5,sc.serial_number,$6,$7::jsonb
         FROM (SELECT $8::uuid AS certificate_id) c
         LEFT JOIN signing_certificate sc ON sc.id = c.certificate_id`,
        [
          request.id,
          `VERIFY-${request.reference}`,
          request.document_hash,
          request.signature_format ?? "EXTERNAL_UNSPECIFIED",
          request.signer_name,
          user.sub,
          JSON.stringify({
            verificationScope: "DOCUMENT_DIGEST_AND_RECORDED_EVIDENCE",
            cryptographicValidation:
              request.signature_format === "SANDBOX_HMAC_SHA256"
                ? "SANDBOX_HMAC"
                : "NOT_PERFORMED_EXTERNAL",
          }),
          request.certificate_id,
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: request.institution_id,
          action: "SIGNING_REQUEST_VERIFIED",
          entityType: "signing_request",
          entityId: request.id,
          detail: `${request.reference} integrity verified`,
          previousState: request.status,
          resultingState: "VERIFIED",
          correlationId,
        },
        client,
      );
    });
    return {
      ...(await this.getRequest(user, request.id)),
      verificationScope: "DOCUMENT_DIGEST_AND_RECORDED_EVIDENCE",
      cryptographicValidation:
        request.signature_format === "SANDBOX_HMAC_SHA256"
          ? "SANDBOX_HMAC_NOT_PRODUCTION"
          : "NOT_PERFORMED_EXTERNAL",
      note:
        request.signature_format === "SANDBOX_HMAC_SHA256"
          ? "Sandbox HMAC verified. This is not a qualified electronic signature."
          : "Document integrity and recorded evidence checked. The external PKI signature was not cryptographically validated by the platform.",
    };
  }

  async cancelRequest(
    user: NgelpPrincipal,
    id: string,
    input: CancelSigningRequestDto,
    correlationId?: string,
  ) {
    this.assertRole(user, SIGN_ROLES, "You cannot cancel a signing request.");
    const request = await this.loadRequest(user, id);
    this.assertRequestScope(user, request);
    if (["SIGNED", "VERIFIED", "CANCELLED"].includes(request.status)) {
      throw new ConflictException({
        code: "SIGNING_REQUEST_NOT_CANCELLABLE",
        detail: `The request is ${request.status}.`,
      });
    }
    await this.pool.query(
      `UPDATE signing_request
       SET status = 'CANCELLED', failure_reason = $2, updated_at = now()
       WHERE id = $1`,
      [request.id, input.reason.trim()],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: request.institution_id,
      action: "SIGNING_REQUEST_CANCELLED",
      entityType: "signing_request",
      entityId: request.id,
      detail: input.reason.trim(),
      previousState: request.status,
      resultingState: "CANCELLED",
      correlationId,
    });
    return this.getRequest(user, request.id);
  }

  private async resolveEntity(
    user: NgelpPrincipal,
    global: boolean,
    userInstitutionId: string | null,
    entityType: string,
    entityId: string,
  ): Promise<{ institutionId: string; documentId: string | null }> {
    let institutionId: string | null = null;
    let documentId: string | null = null;
    if (entityType === "GUARANTEE") {
      const { rows } = await this.pool.query<{
        issuer_institution_id: string;
        signed_document_id: string | null;
      }>(
        "SELECT issuer_institution_id, signed_document_id FROM guarantee WHERE id = $1 LIMIT 1",
        [entityId],
      );
      if (!rows[0]) {
        throw new NotFoundException({ code: "GUARANTEE_NOT_FOUND", detail: "Guarantee not found." });
      }
      institutionId = rows[0].issuer_institution_id;
      documentId = rows[0].signed_document_id;
    } else if (entityType === "DOCUMENT") {
      const { rows } = await this.pool.query<{
        owner_institution_id: string | null;
        id: string;
      }>("SELECT id, owner_institution_id FROM document WHERE id = $1 LIMIT 1", [entityId]);
      if (!rows[0]) {
        throw new NotFoundException({ code: "DOCUMENT_NOT_FOUND", detail: "Document not found." });
      }
      institutionId = rows[0].owner_institution_id;
      documentId = rows[0].id;
    } else if (entityType === "DECISION") {
      const { rows } = await this.pool.query<{
        issuer_institution_id: string;
        court_institution_id: string | null;
        document_id: string | null;
      }>(
        `SELECT jc.issuer_institution_id, jc.court_institution_id, jd.document_id
         FROM judicial_decision jd
         JOIN judicial_case jc ON jc.id = jd.judicial_case_id
         WHERE jd.id = $1 LIMIT 1`,
        [entityId],
      );
      if (!rows[0]) {
        throw new NotFoundException({
          code: "DECISION_NOT_FOUND",
          detail: "Judicial decision not found.",
        });
      }
      if (
        !global &&
        rows[0].issuer_institution_id !== userInstitutionId &&
        rows[0].court_institution_id !== userInstitutionId
      ) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "The decision is outside your institution scope.",
        });
      }
      institutionId = rows[0].issuer_institution_id;
      documentId = rows[0].document_id;
    } else if (entityType === "CLAIM") {
      const { rows } = await this.pool.query<{ issuer_institution_id: string }>(
        `SELECT g.issuer_institution_id
         FROM claim c JOIN guarantee g ON g.id = c.guarantee_id
         WHERE c.id = $1 LIMIT 1`,
        [entityId],
      );
      if (!rows[0]) {
        throw new NotFoundException({ code: "CLAIM_NOT_FOUND", detail: "Claim not found." });
      }
      institutionId = rows[0].issuer_institution_id;
    } else {
      throw new BadRequestException({
        code: "UNSUPPORTED_SIGNATURE_ENTITY",
        detail: `Unsupported entity type ${entityType}.`,
      });
    }
    if (!institutionId) {
      throw new BadRequestException({
        code: "ENTITY_INSTITUTION_REQUIRED",
        detail: "The entity has no institution owner.",
      });
    }
    if (!global && institutionId !== userInstitutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The entity is outside your institution scope.",
      });
    }
    return { institutionId, documentId };
  }

  private async resolveProviderMode(
    institutionId: string,
  ): Promise<{ mode: "MANUAL" | "SANDBOX" | "PRODUCTION"; name: string }> {
    const { rows } = await this.pool.query<{ mode: string; provider_name: string }>(
      `SELECT mode, provider_name FROM integration_config
       WHERE institution_id = $1 AND adapter_type = 'DIGITAL_SIGNATURE'
       ORDER BY updated_at DESC LIMIT 1`,
      [institutionId],
    );
    const cfg = rows[0];
    if (!cfg) return { mode: "MANUAL", name: "External Manual Signature" };
    if (cfg.mode === "SANDBOX") return { mode: "SANDBOX", name: cfg.provider_name };
    if (cfg.mode === "PRODUCTION") return { mode: "PRODUCTION", name: cfg.provider_name };
    return { mode: "MANUAL", name: "External Manual Signature" };
  }

  private assertRequestScope(user: NgelpPrincipal, request: SigningRequestRow): void {
    if (GLOBAL_ROLES.has(user.role)) return;
    if (request.institution_id !== user.institutionId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The signing request belongs to another institution.",
      });
    }
  }

  private async loadCertificate(
    user: NgelpPrincipal,
    id: string,
  ): Promise<CertificateRow> {
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException({
        code: "INVALID_CERTIFICATE_ID",
        detail: "A valid certificate id is required.",
      });
    }
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query<CertificateRow>(
      `SELECT sc.*, i.legal_name AS institution_name
       FROM signing_certificate sc
       JOIN institution i ON i.id = sc.institution_id
       WHERE sc.id = $3 AND ($1::boolean OR sc.institution_id = $2)
       LIMIT 1`,
      [global, institutionId, id],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "CERTIFICATE_NOT_FOUND",
        detail: "Signing certificate not found in your scope.",
      });
    }
    return rows[0];
  }

  private async loadRequest(
    user: NgelpPrincipal,
    id: string,
  ): Promise<SigningRequestRow> {
    if (!UUID_REGEX.test(id) && !id.startsWith("SIG-")) {
      throw new BadRequestException({
        code: "INVALID_SIGNING_REQUEST_ID",
        detail: "A valid signing request id or reference is required.",
      });
    }
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query<SigningRequestRow>(
      `${REQUEST_SELECT}
       WHERE (sr.id::text = $3 OR upper(sr.reference) = upper($3))
         AND ($1::boolean OR sr.institution_id = $2)
       LIMIT 1`,
      [global, institutionId, id],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "SIGNING_REQUEST_NOT_FOUND",
        detail: "Signing request not found in your scope.",
      });
    }
    return rows[0];
  }

  private async failRequest(
    request: SigningRequestRow,
    user: NgelpPrincipal,
    reason: string,
    correlationId?: string,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE signing_request
       SET status = 'FAILED', failure_reason = $2, updated_at = now()
       WHERE id = $1`,
      [request.id, reason.slice(0, 2000)],
    );
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: request.institution_id,
      action: "SIGNING_REQUEST_VERIFICATION_FAILED",
      entityType: "signing_request",
      entityId: request.id,
      detail: reason,
      previousState: request.status,
      resultingState: "FAILED",
      correlationId,
    });
  }
}
