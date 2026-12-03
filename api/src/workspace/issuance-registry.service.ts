import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import { resolveIssuanceFee } from "../billing/tariff";
import {
  AcceptTermsDto,
  AcknowledgeReceiptDto,
  IssuanceConfirmationDto,
} from "./workspace.dto";
import {
  APPLICATION_STATES,
  assertSeparationOfDuties,
  normalizeApplicationStatus,
} from "./workflow-state-machine";

const CONFIRMATION_ALLOWED_ROLES = new Set([
  "INTEGRATION_SERVICE",
  "ISSUER_APPROVER",
  "ISSUER_SIGNATORY",
]);

@Injectable()
export class IssuanceRegistryService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async confirmIssuanceAndRegister(
    actor: NgelpPrincipal,
    input: IssuanceConfirmationDto,
    idempotencyKey?: string,
    correlationId?: string,
  ) {
    if (!CONFIRMATION_ALLOWED_ROLES.has(actor.role)) {
      throw new ForbiddenException({
        code: "AUTHORITY_BOUNDARY_VIOLATION",
        detail:
          "Only an authenticated issuer integration service or authorized Issuer Approver/Signatory may confirm issuance.",
      });
    }
    if (!actor.institutionId) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "Issuer institution scope is required to confirm issuance.",
      });
    }
    if (
      actor.role === "INTEGRATION_SERVICE" &&
      !actor.permissions.includes("issuance:confirm") &&
      !actor.permissions.includes("integration:ingest_event")
    ) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Service client lacks issuance:confirm or integration:ingest_event scope.",
      });
    }

    const digestLower = input.documentDigest.trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(digestLower)) {
      throw new BadRequestException({
        code: "INVALID_DOCUMENT_DIGEST",
        detail: "documentDigest must be a valid 64-character SHA-256 hex digest.",
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const existingConfRes = await client.query(
        `SELECT * FROM issuance_confirmation
         WHERE institution_id = $1 AND confirmation_id = $2
         LIMIT 1`,
        [actor.institutionId, input.confirmationId.trim()],
      );
      if (existingConfRes.rows[0]) {
        const prev = existingConfRes.rows[0];
        const samePayload =
          prev.application_id === input.applicationId ||
          prev.issuer_instrument_ref.toUpperCase() === input.issuerInstrumentRef.trim().toUpperCase();
        if (
          samePayload &&
          Math.abs(Number(prev.amount) - Number(input.amount)) < 0.01 &&
          prev.document_digest.toLowerCase() === digestLower
        ) {
          const existingGuaranteeRes = await client.query(
            "SELECT * FROM guarantee WHERE issuance_confirmation_id = $1 OR application_id = $2 LIMIT 1",
            [prev.id, prev.application_id],
          );
          await client.query("COMMIT");
          return {
            idempotentReplay: true,
            confirmation: prev,
            guarantee: existingGuaranteeRes.rows[0] ?? null,
          };
        }
        await client.query("ROLLBACK");
        throw new ConflictException({
          code: "CONFLICTING_CONFIRMATION",
          detail: `Confirmation ID ${input.confirmationId} was already used with different instrument details.`,
        });
      }

      const appRes = await client.query(
        `SELECT * FROM guarantee_application
         WHERE id::text = $1 OR upper(reference) = upper($1)
         FOR UPDATE`,
        [input.applicationId],
      );
      const app = appRes.rows[0];
      if (!app) {
        throw new NotFoundException({
          code: "NOT_FOUND",
          detail: "Application not found.",
        });
      }
      if (app.issuer_institution_id !== actor.institutionId) {
        throw new ForbiddenException({
          code: "CROSS_TENANT_DENIED",
          detail: "Issuance confirmation rejected: institution does not match selected issuer.",
        });
      }

      if (actor.role !== "INTEGRATION_SERVICE") {
        assertSeparationOfDuties({
          stage: "CONFIRMATION",
          actorUserId: actor.sub,
          makerUserId: app.maker_user_id,
          checkerUserId: app.checker_user_id,
        });
      }

      const canonicalStatus = normalizeApplicationStatus(app.status);
      const confirmableStates: string[] = [
        APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION,
        APPLICATION_STATES.ISSUER_APPROVED,
        APPLICATION_STATES.REGISTRY_EXCEPTION,
      ];
      if (!confirmableStates.includes(canonicalStatus)) {
        throw new ConflictException({
          code: "INVALID_STATE_TRANSITION",
          detail: `Application ${app.reference} must have recorded issuer approval before issuance confirmation (current status: ${app.status}).`,
        });
      }

      const alreadyGuarRes = await client.query(
        "SELECT * FROM guarantee WHERE application_id = $1 AND registry_status <> 'QUARANTINED' LIMIT 1",
        [app.id],
      );
      if (alreadyGuarRes.rows[0]) {
        await client.query("COMMIT");
        return {
          idempotentReplay: true,
          confirmation: null,
          guarantee: alreadyGuarRes.rows[0],
        };
      }

      const errors: Array<{ code: string; message: string }> = [];
      if (Math.abs(Number(input.amount) - Number(app.amount)) > 0.009) {
        errors.push({
          code: "AMOUNT_MISMATCH",
          message: `Confirmed amount (${input.amount}) does not match approved application amount (${app.amount}).`,
        });
      }
      const confCurrency = (input.currency || app.currency || "ETB").toUpperCase();
      if (confCurrency !== (app.currency || "ETB").toUpperCase()) {
        errors.push({
          code: "CURRENCY_MISMATCH",
          message: `Confirmed currency (${confCurrency}) does not match application currency (${app.currency}).`,
        });
      }
      if (
        input.beneficiaryName &&
        input.beneficiaryName.trim().toLowerCase() !== String(app.beneficiary_name).trim().toLowerCase()
      ) {
        errors.push({
          code: "BENEFICIARY_MISMATCH",
          message: `Confirmed beneficiary (${input.beneficiaryName}) does not match application beneficiary (${app.beneficiary_name}).`,
        });
      }
      if (
        input.applicantName &&
        input.applicantName.trim().toLowerCase() !== String(app.applicant_name).trim().toLowerCase()
      ) {
        errors.push({
          code: "APPLICANT_MISMATCH",
          message: `Confirmed applicant (${input.applicantName}) does not match application applicant (${app.applicant_name}).`,
        });
      }
      if (input.expiryDate <= input.effectiveDate) {
        errors.push({
          code: "INVALID_DATES",
          message: "Expiry date must be later than effective date.",
        });
      }

      if (input.signedDocumentId) {
        const docRes = await client.query<{
          id: string;
          sha256_hash: string;
          owner_institution_id: string | null;
        }>("SELECT id, sha256_hash, owner_institution_id FROM document WHERE id = $1 LIMIT 1", [
          input.signedDocumentId,
        ]);
        const doc = docRes.rows[0];
        if (!doc) {
          errors.push({
            code: "SIGNED_DOCUMENT_NOT_FOUND",
            message: "Referenced signed document does not exist.",
          });
        } else if (doc.sha256_hash.toLowerCase() !== digestLower) {
          errors.push({
            code: "DOCUMENT_DIGEST_MISMATCH",
            message: "Provided documentDigest does not match the stored signed document SHA-256 hash.",
          });
        }
      }

      const sig = input.signatureEvidence ?? {};
      if (sig.signatureValid === false) {
        errors.push({
          code: "INVALID_SIGNATURE_EVIDENCE",
          message: "Signature validation evidence indicates an invalid or untrusted signature.",
        });
      }
      if (!sig.algorithm && !sig.signerIdentity && !sig.certificateThumbprint) {
        errors.push({
          code: "MISSING_SIGNATURE_EVIDENCE",
          message: "Signature evidence must include algorithm, signerIdentity, or certificateThumbprint.",
        });
      }

      const dupInstrumentRes = await client.query<{ reference: string }>(
        `SELECT reference FROM guarantee
         WHERE issuer_institution_id = $1
           AND upper(issuer_guarantee_number) = upper($2)
           AND registry_status <> 'QUARANTINED'
         LIMIT 1`,
        [actor.institutionId, input.issuerInstrumentRef.trim()],
      );
      if (dupInstrumentRes.rows[0]) {
        errors.push({
          code: "DUPLICATE_ISSUER_INSTRUMENT_REF",
          message: `Issuer instrument reference ${input.issuerInstrumentRef} is already registered on ${dupInstrumentRes.rows[0].reference}.`,
        });
      }

      const seqConfRes = await client.query<{ seq: string }>("SELECT nextval('seq_ng_conf_ref')::text AS seq");
      const year = new Date().getFullYear();
      const confRef = `NGELP-CONF-${year}-${seqConfRes.rows[0].seq.padStart(6, "0")}`;
      const sourceChannel =
        input.sourceChannel ||
        (actor.role === "INTEGRATION_SERVICE" ? "INTEGRATION_API" : "SANDBOX_ADAPTER");

      if (errors.length > 0) {
        const qConfRes = await client.query(
          `INSERT INTO issuance_confirmation
             (reference, application_id, institution_id, issuer_instrument_ref, confirmation_id,
              source_channel, applicant_name, beneficiary_name, product_code, amount, currency,
              effective_date, expiry_date, signed_document_id, signed_artifact_ref, document_digest,
              signature_evidence, auth_evidence, validation_status, validation_errors, correlation_id,
              idempotency_key, confirmed_by_user_id, issuer_event_at, validated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,
                   'QUARANTINED',$19::jsonb,$20,$21,$22,$23,now())
           RETURNING *`,
          [
            confRef,
            app.id,
            actor.institutionId,
            input.issuerInstrumentRef.trim(),
            input.confirmationId.trim(),
            sourceChannel,
            input.applicantName?.trim() || app.applicant_name,
            input.beneficiaryName?.trim() || app.beneficiary_name,
            input.productCode || app.product_code,
            input.amount,
            confCurrency,
            input.effectiveDate,
            input.expiryDate,
            input.signedDocumentId || null,
            input.signedArtifactRef || null,
            digestLower,
            JSON.stringify(sig),
            JSON.stringify({
              actorId: actor.sub,
              actorRole: actor.role,
              tokenType: actor.tokenType ?? "USER",
            }),
            JSON.stringify(errors),
            correlationId ?? null,
            idempotencyKey ?? null,
            actor.tokenType === "SERVICE" ? null : actor.sub,
            input.issuerEventAt ? new Date(input.issuerEventAt) : new Date(),
          ],
        );

        await client.query(
          `UPDATE guarantee_application
           SET status = 'REGISTRY_EXCEPTION',
               issuance_confirmation_status = 'QUARANTINED',
               registry_status = 'REGISTRY_EXCEPTION',
               decision_note = $2,
               version = version + 1,
               updated_at = now()
           WHERE id = $1`,
          [app.id, errors.map((e) => e.message).join("; ").slice(0, 480)],
        );

        await this.recordAppEvent(client, {
          applicationId: app.id,
          actor,
          eventType: "ISSUANCE_CONFIRMATION_QUARANTINED",
          fromStatus: canonicalStatus,
          toStatus: APPLICATION_STATES.REGISTRY_EXCEPTION,
          summary: `Issuance confirmation ${confRef} quarantined: ${errors.map((e) => e.code).join(", ")}`,
          internalOnly: true,
          metadata: { errors, confirmationRef: confRef },
          correlationId,
        });

        await client.query(
          `INSERT INTO reconciliation_record
             (reference, institution_id, external_reference, edgn_status, external_status,
              edgn_amount, external_amount, mismatch_type, resolution_status, resolution_note)
           VALUES ($1,$2,$3,$4,'QUARANTINED',$5,$6,$7,'OPEN',$8)`,
          [
            `REC-${year}-${randomBytes(3).toString("hex").toUpperCase()}`,
            actor.institutionId,
            input.issuerInstrumentRef.trim(),
            canonicalStatus,
            app.amount,
            input.amount,
            errors[0].code,
            errors.map((e) => e.message).join("; ").slice(0, 580),
          ],
        );

        await this.audit.record(
          {
            actorEmail: actor.email,
            actorUserId: actor.tokenType === "SERVICE" ? null : actor.sub,
            institutionId: actor.institutionId,
            action: "ISSUANCE_CONFIRMATION_QUARANTINED",
            entityType: "issuance_confirmation",
            entityId: qConfRes.rows[0].id,
            detail: `${confRef} quarantined for ${app.reference}: ${errors.map((e) => e.code).join(", ")}`,
            correlationId,
            previousState: canonicalStatus,
            resultingState: APPLICATION_STATES.REGISTRY_EXCEPTION,
            authorizationOutcome: "DENIED",
          },
          client,
        );

        await client.query("COMMIT");
        throw new UnprocessableEntityException({
          code: "ISSUANCE_VALIDATION_FAILED",
          title: "Issuance confirmation quarantined",
          detail: errors.map((e) => e.message).join(" "),
          fieldErrors: errors.map((e) => ({ field: e.code, message: e.message })),
          confirmationId: qConfRes.rows[0].id,
          confirmationReference: confRef,
        });
      }

      const confInsertRes = await client.query(
        `INSERT INTO issuance_confirmation
           (reference, application_id, institution_id, issuer_instrument_ref, confirmation_id,
            source_channel, applicant_name, beneficiary_name, product_code, amount, currency,
            effective_date, expiry_date, signed_document_id, signed_artifact_ref, document_digest,
            signature_evidence, auth_evidence, validation_status, validation_errors, correlation_id,
            idempotency_key, confirmed_by_user_id, issuer_event_at, validated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,
                 'VALIDATED','[]'::jsonb,$19,$20,$21,$22,now())
         RETURNING *`,
        [
          confRef,
          app.id,
          actor.institutionId,
          input.issuerInstrumentRef.trim(),
          input.confirmationId.trim(),
          sourceChannel,
          app.applicant_name,
          app.beneficiary_name,
          input.productCode || app.product_code,
          input.amount,
          confCurrency,
          input.effectiveDate,
          input.expiryDate,
          input.signedDocumentId || null,
          input.signedArtifactRef || null,
          digestLower,
          JSON.stringify(sig),
          JSON.stringify({
            actorId: actor.sub,
            actorRole: actor.role,
            tokenType: actor.tokenType ?? "USER",
          }),
          correlationId ?? null,
          idempotencyKey ?? null,
          actor.tokenType === "SERVICE" ? null : actor.sub,
          input.issuerEventAt ? new Date(input.issuerEventAt) : new Date(),
        ],
      );
      const confRow = confInsertRes.rows[0];

      const [guarSeqRes, verSeqRes] = await Promise.all([
        client.query<{ seq: string }>("SELECT nextval('seq_ng_guar_ref')::text AS seq"),
        client.query<{ seq: string }>("SELECT nextval('seq_ng_verif_ref')::text AS seq"),
      ]);
      const guaranteeRef = `NGELP-GUAR-${year}-${guarSeqRes.rows[0].seq.padStart(6, "0")}`;
      const verificationRef = `NGELP-VER-${year}-${verSeqRes.rows[0].seq.padStart(6, "0")}`;
      const issueDate = new Date().toISOString().slice(0, 10);

      const canonicalDoc = JSON.stringify({
        reference: guaranteeRef,
        verificationReference: verificationRef,
        issuerGuaranteeNo: input.issuerInstrumentRef.trim(),
        issuerConfirmationRef: confRef,
        applicant: app.applicant_name,
        beneficiary: app.beneficiary_name,
        issuer: app.issuer_name,
        type: app.guarantee_type,
        amount: Number(app.amount),
        currency: confCurrency,
        issueDate,
        effectiveDate: input.effectiveDate,
        expiryDate: input.expiryDate,
        contractReference: app.contract_reference,
        tenderReference: app.tender_reference,
        documentDigest: digestLower,
      });

      const guaranteeInsert = await client.query(
        `INSERT INTO guarantee
           (reference, verification_reference, application_id, product_id, issuer_guarantee_number,
            issuer_confirmation_ref, issuance_confirmation_id, signed_document_id, rule_version_id,
            applicant_name, applicant_institution_id, beneficiary_name, beneficiary_institution_id,
            issuer_name, issuer_institution_id, guarantee_type, amount, currency,
            status, registry_status, lifecycle_status, delivery_status, discharge_status,
            issue_date, effective_date, expiry_date, branch, contract_reference, contract_title,
            version, signature_status, signature_algorithm, signature_validation_result,
            document_hash, signed_by_user_id, signed_at, delivered_at, public_visible_amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
                 'ACTIVE','REGISTERED','ACTIVE','DELIVERED','NOT_DISCHARGED',
                 $19,$20,$21,$22,$23,$24,1,'SIGNED',$25,'VALID_AUTHORIZED_ISSUER_SEAL',
                 $26,$27,now(),now(),TRUE)
         RETURNING *`,
        [
          guaranteeRef,
          verificationRef,
          app.id,
          app.product_id,
          input.issuerInstrumentRef.trim(),
          confRef,
          confRow.id,
          input.signedDocumentId || null,
          app.rule_version_id || null,
          app.applicant_name,
          app.applicant_institution_id,
          app.beneficiary_name,
          app.beneficiary_institution_id,
          app.issuer_name,
          app.issuer_institution_id,
          app.guarantee_type,
          app.amount,
          confCurrency,
          issueDate,
          input.effectiveDate,
          input.expiryDate,
          app.branch || "Head Office",
          app.contract_reference,
          app.contract_title,
          sig.algorithm || "RSA-SHA256-ISSUER",
          digestLower,
          actor.tokenType === "SERVICE" ? null : actor.sub,
        ],
      );
      const guaranteeRow = guaranteeInsert.rows[0];

      await client.query(
        `INSERT INTO guarantee_version
           (guarantee_id, version_no, change_type, amount, effective_date, expiry_date,
            terms_snapshot, document_hash, signed_by_user_id, reason)
         VALUES ($1, 1, 'ISSUANCE', $2, $3, $4, $5::jsonb, $6, $7, $8)`,
        [
          guaranteeRow.id,
          app.amount,
          input.effectiveDate,
          input.expiryDate,
          canonicalDoc,
          digestLower,
          actor.tokenType === "SERVICE" ? null : actor.sub,
          input.reason?.trim() || `Registered from authoritative issuer confirmation ${confRef}`,
        ],
      );

      await client.query(
        `INSERT INTO registry_event
           (guarantee_id, actor_user_id, actor_name, actor_role, event_type,
            from_registry_status, to_registry_status, summary, metadata, correlation_id)
         VALUES
           ($1,$2,$3,$4,'ISSUER_CONFIRMATION_VALIDATED','ISSUER_CONFIRMED','REGISTERED',$5,$6::jsonb,$7),
           ($1,$2,$3,$4,'DELIVERED_TO_BENEFICIARY','REGISTERED','REGISTERED',$8,$9::jsonb,$7)`,
        [
          guaranteeRow.id,
          actor.tokenType === "SERVICE" ? null : actor.sub,
          actor.email,
          actor.role,
          `Registered ${guaranteeRef} from issuer confirmation ${confRef} (issuer ref: ${input.issuerInstrumentRef.trim()})`,
          JSON.stringify({ confirmationId: confRow.id, sourceChannel }),
          correlationId ?? null,
          `Authorized guarantee ${guaranteeRef} delivered to ${app.beneficiary_name}`,
          JSON.stringify({ beneficiaryInstitutionId: app.beneficiary_institution_id }),
        ],
      );

      await client.query(
        `UPDATE guarantee_application
         SET status = 'DELIVERED_TO_BENEFICIARY',
             issuance_confirmation_status = 'CONFIRMED',
             registry_status = 'REGISTERED',
             delivery_status = 'DELIVERED',
             decision_note = $2,
             version = version + 1,
             updated_at = now()
         WHERE id = $1`,
        [app.id, `Confirmed (${confRef}) & Registered as ${guaranteeRef}`],
      );

      await this.recordAppEvent(client, {
        applicationId: app.id,
        actor,
        eventType: "ISSUER_CONFIRMED",
        fromStatus: canonicalStatus,
        toStatus: APPLICATION_STATES.ISSUER_CONFIRMED,
        summary: `Authoritative issuer confirmation ${confRef} received (${sourceChannel})`,
        internalOnly: false,
        metadata: { confirmationId: confRow.id, issuerInstrumentRef: input.issuerInstrumentRef.trim() },
        correlationId,
      });
      await this.recordAppEvent(client, {
        applicationId: app.id,
        actor,
        eventType: "GUARANTEE_REGISTERED",
        fromStatus: APPLICATION_STATES.ISSUER_CONFIRMED,
        toStatus: APPLICATION_STATES.REGISTERED,
        summary: `Validated & registered in National Guarantee Registry as ${guaranteeRef}`,
        internalOnly: false,
        metadata: { guaranteeId: guaranteeRow.id, verificationReference: verificationRef },
        correlationId,
      });
      await this.recordAppEvent(client, {
        applicationId: app.id,
        actor,
        eventType: "DELIVERED_TO_BENEFICIARY",
        fromStatus: APPLICATION_STATES.REGISTERED,
        toStatus: APPLICATION_STATES.DELIVERED_TO_BENEFICIARY,
        summary: `Authorized guarantee ${guaranteeRef} delivered to ${app.beneficiary_name}`,
        internalOnly: false,
        metadata: { guaranteeId: guaranteeRow.id },
        correlationId,
      });

      const exchangeFee = await resolveIssuanceFee(
        client,
        Number(app.amount),
        confCurrency,
        issueDate,
      );
      await client.query(
        `INSERT INTO platform_fee_record
           (reference, institution_id, guarantee_id, fee_type, amount, currency,
            billing_status, period_month, tariff_id, tariff_code, tariff_version,
            fee_source, calculation_note)
         VALUES ($1,$2,$3,'ISSUANCE_EXCHANGE_FEE',$4,$5,'PENDING',$6,$7,$8,$9,$10,$11)`,
        [
          `FEE-${year}-${guarSeqRes.rows[0].seq.padStart(6, "0")}`,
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
          title: "Guarantee registered in National Registry",
          message: `Guarantee ${guaranteeRef} issued by ${app.issuer_name} is now registered.`,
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
          title: "New registered guarantee delivered",
          message: `Guarantee ${guaranteeRef} (${confCurrency} ${Number(app.amount).toLocaleString()}) has been delivered to your inbox.`,
          href: `/beneficiary/guarantees/${guaranteeRow.id}`,
          entityType: "guarantee",
          entityId: guaranteeRow.id,
        },
        client,
      );

      await this.audit.record(
        {
          actorEmail: actor.email,
          actorUserId: actor.tokenType === "SERVICE" ? null : actor.sub,
          institutionId: actor.institutionId,
          action: "GUARANTEE_CONFIRMED_AND_REGISTERED",
          entityType: "guarantee",
          entityId: guaranteeRow.id,
          detail: `${guaranteeRef} registered from ${app.reference} via ${confRef} (${sourceChannel})`,
          correlationId,
          previousState: canonicalStatus,
          resultingState: "REGISTERED",
        },
        client,
      );

      await client.query("COMMIT");
      return {
        idempotentReplay: false,
        confirmation: confRow,
        guarantee: guaranteeRow,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listIssuanceConfirmations(actor: NgelpPrincipal) {
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";
    const { rows } = await this.pool.query(
      `SELECT ic.*, ga.reference AS application_reference, g.reference AS guarantee_reference
       FROM issuance_confirmation ic
       JOIN guarantee_application ga ON ga.id = ic.application_id
       LEFT JOIN guarantee g ON g.issuance_confirmation_id = ic.id
       WHERE $1::boolean OR ic.institution_id = $2
       ORDER BY ic.received_at DESC
       LIMIT 200`,
      [isGlobal, actor.institutionId],
    );
    return { content: rows, totalElements: rows.length };
  }

  async listBeneficiaryGuarantees(actor: NgelpPrincipal, query: { status?: string; search?: string } = {}) {
    if (!actor.institutionId && actor.role !== "PLATFORM_OPERATOR" && actor.role !== "REGULATOR") {
      throw new ForbiddenException({ code: "NO_INSTITUTION_SCOPE", detail: "Institution scope required." });
    }
    const instRes = actor.institutionId
      ? await this.pool.query<{ legal_name: string }>(
          "SELECT legal_name FROM institution WHERE id = $1 LIMIT 1",
          [actor.institutionId],
        )
      : { rows: [] };
    const instName = instRes.rows[0]?.legal_name ?? null;
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";

    const conditions: string[] = [
      `g.registry_status IN ('REGISTERED', 'DISPUTED', 'SUPERSEDED')`,
      `($1::boolean OR g.beneficiary_institution_id = $2 OR ($3::text IS NOT NULL AND lower(g.beneficiary_name) = lower($3)))`,
    ];
    const values: unknown[] = [isGlobal, actor.institutionId, instName];
    if (query.status) {
      values.push(query.status);
      conditions.push(`g.status = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(g.reference) LIKE $${values.length} OR lower(g.applicant_name) LIKE $${values.length} OR lower(g.issuer_name) LIKE $${values.length})`,
      );
    }

    const { rows } = await this.pool.query(
      `SELECT g.* FROM guarantee g
       WHERE ${conditions.join(" AND ")}
       ORDER BY g.created_at DESC
       LIMIT 200`,
      values,
    );
    return { content: rows, totalElements: rows.length };
  }

  async acknowledgeReceipt(
    actor: NgelpPrincipal,
    guaranteeIdOrRef: string,
    input: AcknowledgeReceiptDto,
  ) {
    const g = await this.loadBeneficiaryOwnedGuarantee(actor, guaranteeIdOrRef);
    const { rows } = await this.pool.query(
      `UPDATE guarantee
       SET delivery_status = CASE WHEN delivery_status = 'TERMS_ACCEPTED' THEN 'TERMS_ACCEPTED' ELSE 'RECEIPT_ACKNOWLEDGED' END,
           receipt_acknowledged_at = COALESCE(receipt_acknowledged_at, now()),
           receipt_acknowledged_by = COALESCE(receipt_acknowledged_by, $2),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [g.id, actor.sub],
    );

    await this.pool.query(
      `INSERT INTO registry_event
         (guarantee_id, actor_user_id, actor_name, actor_role, event_type,
          from_registry_status, to_registry_status, summary, metadata)
       VALUES ($1,$2,$3,$4,'BENEFICIARY_RECEIPT_ACKNOWLEDGED',$5,$5,$6,$7::jsonb)`,
      [
        g.id,
        actor.sub,
        actor.email,
        actor.role,
        g.registry_status,
        `Beneficiary acknowledged receipt of ${g.reference}${input.note ? `: ${input.note}` : ""}`,
        JSON.stringify({ note: input.note ?? null, distinctFromTermsAcceptance: true }),
      ],
    );

    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: actor.institutionId,
      action: "GUARANTEE_RECEIPT_ACKNOWLEDGED",
      entityType: "guarantee",
      entityId: g.id,
      detail: `Beneficiary acknowledged receipt of ${g.reference} (terms acceptance separate)`,
    });
    return rows[0];
  }

  async acceptTerms(
    actor: NgelpPrincipal,
    guaranteeIdOrRef: string,
    input: AcceptTermsDto,
  ) {
    if (!input.accepted) {
      throw new BadRequestException({
        code: "ACCEPTANCE_REQUIRED",
        detail: "Confirm acceptance=true to record beneficiary instrument acceptance.",
      });
    }
    const g = await this.loadBeneficiaryOwnedGuarantee(actor, guaranteeIdOrRef);
    const { rows } = await this.pool.query(
      `UPDATE guarantee
       SET delivery_status = 'TERMS_ACCEPTED',
           receipt_acknowledged_at = COALESCE(receipt_acknowledged_at, now()),
           receipt_acknowledged_by = COALESCE(receipt_acknowledged_by, $2),
           terms_accepted_at = now(),
           terms_accepted_by = $2,
           terms_acceptance_note = $3,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [g.id, actor.sub, input.note?.trim() || "Beneficiary accepted guarantee instrument terms"],
    );

    await this.pool.query(
      `INSERT INTO registry_event
         (guarantee_id, actor_user_id, actor_name, actor_role, event_type,
          from_registry_status, to_registry_status, summary, metadata)
       VALUES ($1,$2,$3,$4,'BENEFICIARY_TERMS_ACCEPTED',$5,$5,$6,$7::jsonb)`,
      [
        g.id,
        actor.sub,
        actor.email,
        actor.role,
        g.registry_status,
        `Beneficiary accepted terms of ${g.reference}`,
        JSON.stringify({ note: input.note ?? null }),
      ],
    );

    await this.audit.record({
      actorEmail: actor.email,
      actorUserId: actor.sub,
      institutionId: actor.institutionId,
      action: "GUARANTEE_TERMS_ACCEPTED",
      entityType: "guarantee",
      entityId: g.id,
      detail: `Beneficiary accepted instrument terms for ${g.reference}`,
    });
    return rows[0];
  }

  async verifyAuthenticated(actor: NgelpPrincipal, idOrRef: string, ip?: string) {
    const instRes = actor.institutionId
      ? await this.pool.query<{ legal_name: string }>(
          "SELECT legal_name FROM institution WHERE id = $1 LIMIT 1",
          [actor.institutionId],
        )
      : { rows: [] };
    const instName = instRes.rows[0]?.legal_name ?? null;
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";

    const { rows } = await this.pool.query(
      `SELECT g.*, ic.confirmation_id, ic.validation_status AS confirmation_validation_status,
              ic.source_channel AS confirmation_source_channel, ic.amount AS confirmed_amount
       FROM guarantee g
       LEFT JOIN issuance_confirmation ic ON ic.id = g.issuance_confirmation_id
       WHERE (g.id::text = $1 OR upper(g.reference) = upper($1) OR upper(coalesce(g.verification_reference, '')) = upper($1))
         AND ($2::boolean
              OR g.applicant_institution_id = $3
              OR g.issuer_institution_id = $3
              OR g.beneficiary_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(g.beneficiary_name) = lower($4)))
       LIMIT 1`,
      [idOrRef, isGlobal, actor.institutionId, instName],
    );
    const g = rows[0];
    if (!g) {
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "Guarantee not found within your authorized scope.",
      });
    }

    const mismatch =
      g.confirmed_amount !== null &&
      g.confirmed_amount !== undefined &&
      Math.abs(Number(g.confirmed_amount) - Number(g.amount)) > 0.01;

    await this.pool.query(
      `INSERT INTO beneficiary_verification_log
         (guarantee_id, reference_queried, verification_channel, outcome, verifier_ip, verifier_user_id)
       VALUES ($1, $2, 'AUTHENTICATED_API', $3, $4, $5)`,
      [g.id, g.reference, mismatch ? "DISCREPANCY" : "VERIFIED", ip ?? null, actor.sub],
    );

    return {
      guaranteeId: g.id,
      reference: g.reference,
      verificationReference: g.verification_reference,
      issuerName: g.issuer_name,
      issuerGuaranteeNumber: g.issuer_guarantee_number,
      applicantName: g.applicant_name,
      beneficiaryName: g.beneficiary_name,
      guaranteeType: g.guarantee_type,
      amount: Number(g.amount),
      currency: g.currency,
      issueDate: g.issue_date,
      effectiveDate: g.effective_date,
      expiryDate: g.expiry_date,
      registryStatus: g.registry_status,
      lifecycleStatus: g.status,
      deliveryStatus: g.delivery_status,
      version: g.version,
      signatureValid: g.signature_status === "SIGNED" && Boolean(g.document_hash),
      documentHash: g.document_hash,
      reconciliationException: mismatch,
      verifiedAt: new Date().toISOString(),
    };
  }

  async getGuaranteeVersions(actor: NgelpPrincipal, idOrRef: string) {
    const g = await this.loadAuthorizedGuarantee(actor, idOrRef);
    const { rows } = await this.pool.query(
      `SELECT v.*, u.full_name AS signed_by_name
       FROM guarantee_version v
       LEFT JOIN platform_user u ON u.id = v.signed_by_user_id
       WHERE v.guarantee_id = $1
       ORDER BY v.version_no DESC`,
      [g.id],
    );
    return { content: rows, totalElements: rows.length };
  }

  async getGuaranteeHistory(actor: NgelpPrincipal, idOrRef: string) {
    const g = await this.loadAuthorizedGuarantee(actor, idOrRef);
    const { rows } = await this.pool.query(
      `SELECT * FROM registry_event WHERE guarantee_id = $1 ORDER BY created_at ASC`,
      [g.id],
    );
    return { content: rows, totalElements: rows.length };
  }

  private async loadAuthorizedGuarantee(actor: NgelpPrincipal, idOrRef: string) {
    const instRes = actor.institutionId
      ? await this.pool.query<{ legal_name: string }>(
          "SELECT legal_name FROM institution WHERE id = $1 LIMIT 1",
          [actor.institutionId],
        )
      : { rows: [] };
    const instName = instRes.rows[0]?.legal_name ?? null;
    const isGlobal = actor.role === "PLATFORM_OPERATOR" || actor.role === "REGULATOR";

    const { rows } = await this.pool.query(
      `SELECT * FROM guarantee
       WHERE (id::text = $1 OR upper(reference) = upper($1) OR upper(coalesce(verification_reference, '')) = upper($1))
         AND ($2::boolean
              OR applicant_institution_id = $3
              OR issuer_institution_id = $3
              OR beneficiary_institution_id = $3
              OR ($4::text IS NOT NULL AND lower(beneficiary_name) = lower($4)))
       LIMIT 1`,
      [idOrRef, isGlobal, actor.institutionId, instName],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "Guarantee not found within your institutional scope.",
      });
    }
    return rows[0];
  }

  private async loadBeneficiaryOwnedGuarantee(actor: NgelpPrincipal, idOrRef: string) {
    if (!["BENEFICIARY_OFFICER", "BENEFICIARY"].includes(actor.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an authorized Beneficiary user may perform receipt or acceptance actions.",
      });
    }
    const instRes = actor.institutionId
      ? await this.pool.query<{ legal_name: string }>(
          "SELECT legal_name FROM institution WHERE id = $1 LIMIT 1",
          [actor.institutionId],
        )
      : { rows: [] };
    const instName = instRes.rows[0]?.legal_name ?? null;

    const { rows } = await this.pool.query(
      `SELECT * FROM guarantee
       WHERE (id::text = $1 OR upper(reference) = upper($1))
         AND registry_status IN ('REGISTERED', 'DISPUTED', 'SUPERSEDED')
         AND (beneficiary_institution_id = $2 OR ($3::text IS NOT NULL AND lower(beneficiary_name) = lower($3)))
       LIMIT 1`,
      [idOrRef, actor.institutionId, instName],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "GUARANTEE_NOT_FOUND",
        detail: "Registered guarantee not found within your beneficiary institution.",
      });
    }
    return rows[0];
  }

  private async recordAppEvent(
    client: import("pg").PoolClient,
    params: {
      applicationId: string;
      actor: NgelpPrincipal;
      eventType: string;
      fromStatus: string | null;
      toStatus: string;
      summary: string;
      internalOnly: boolean;
      metadata?: Record<string, unknown>;
      correlationId?: string;
    },
  ) {
    await client.query(
      `INSERT INTO application_event
         (application_id, actor_user_id, actor_name, actor_role, actor_institution_id,
          event_type, from_status, to_status, summary, internal_only, metadata, correlation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12)`,
      [
        params.applicationId,
        params.actor.tokenType === "SERVICE" ? null : params.actor.sub,
        params.actor.email,
        params.actor.role,
        params.actor.institutionId,
        params.eventType,
        params.fromStatus,
        params.toStatus,
        params.summary.slice(0, 1000),
        params.internalOnly,
        JSON.stringify(params.metadata ?? {}),
        params.correlationId ?? null,
      ],
    );
  }
}
