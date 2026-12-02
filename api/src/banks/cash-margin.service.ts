import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { AuditService } from "../common/audit.service";
import type { NgelpPrincipal } from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { PG_POOL } from "../database";
import { LegalHoldService } from "../legal/legal-hold.service";
import { adapterCatalog, resolveBankAdapter } from "./bank-adapter";
import {
  CashMarginDecisionDto,
  CreateCashMarginDto,
  ReleaseCashMarginDto,
  VerifyBankAccountDto,
} from "./cash-margin.dto";
import {
  CASH_MARGIN_ACTIONS,
  CASH_MARGIN_METHODS,
  CASH_MARGIN_TXN_STATUSES,
  assertReleaseAllowed,
  assertSeparationOfDuties,
  computeMarginAmount,
  maskAccountNumber,
} from "./cash-margin-state";

const ISSUER_WRITE_ROLES = new Set([
  "ISSUER_MAKER",
  "ISSUER_CHECKER",
  "ISSUER_APPROVER",
  "ISSUER_SIGNATORY",
  "INSTITUTION_ADMIN",
]);
const MAKER_ROLES = new Set(["ISSUER_MAKER", "INSTITUTION_ADMIN"]);
const APPROVER_ROLES = new Set([
  "ISSUER_CHECKER",
  "ISSUER_APPROVER",
  "INSTITUTION_ADMIN",
]);
const GLOBAL_READ_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
]);

interface CashMarginRow {
  id: string;
  reference: string;
  guarantee_id: string | null;
  application_id: string | null;
  applicant_institution_id: string | null;
  issuer_institution_id: string;
  source_account_id: string | null;
  margin_account_reference: string | null;
  guarantee_amount: string | number;
  margin_percentage: string | number | null;
  margin_amount: string | number;
  currency: string;
  method: string;
  status: string;
  bank_transaction_reference: string | null;
  bank_confirmation_reference: string | null;
  transferred_at: string | null;
  released_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
  guarantee_reference?: string | null;
  source_account_last4?: string | null;
}

interface CashMarginTxnRow {
  id: string;
  reference: string;
  ledger_id: string;
  action: string;
  amount: string | number;
  currency: string;
  status: string;
  initiated_by_user_id: string;
  approved_by_user_id: string | null;
  rejected_by_user_id: string | null;
  decision_reason: string | null;
  idempotency_key: string | null;
  adapter_code: string | null;
  environment: string | null;
  adapter_reference: string | null;
  adapter_status: string | null;
  attempt_count: number;
  last_error: string | null;
  requested_at: string;
  approved_at: string | null;
  executed_at: string | null;
  created_at: string;
}

function num(value: string | number | null | undefined): number {
  return value === null || value === undefined ? 0 : Number(value);
}

function iso(value: string | null | undefined): string | null {
  return value ?? null;
}

/**
 * When a release/refund request is rejected or fails, the ledger must return to its
 * pre-release state instead of becoming unusable.
 */
function fallbackLedgerStatus(action: string): string {
  if (action === "RELEASE") return "BLOCKED";
  if (action === "REFUND") return "TRANSFERRED";
  return "REJECTED";
}

function successLedgerStatus(action: string): string {
  if (action === "TRANSFER") return "TRANSFERRED";
  if (action === "HOLD") return "BLOCKED";
  if (action === "RELEASE") return "RELEASED";
  if (action === "REFUND") return "REFUNDED";
  return "SUCCESS";
}

function mapLedger(row: CashMarginRow) {
  return {
    id: row.id,
    reference: row.reference,
    guaranteeId: row.guarantee_id,
    guaranteeReference: row.guarantee_reference ?? null,
    applicationId: row.application_id,
    applicantInstitutionId: row.applicant_institution_id,
    issuerInstitutionId: row.issuer_institution_id,
    sourceAccountId: row.source_account_id,
    sourceAccountMasked: row.source_account_last4
      ? `****${row.source_account_last4}`
      : null,
    marginAccountReference: row.margin_account_reference,
    guaranteeAmount: num(row.guarantee_amount),
    marginPercentage: row.margin_percentage === null ? null : num(row.margin_percentage),
    marginAmount: num(row.margin_amount),
    currency: row.currency,
    method: row.method,
    status: row.status,
    bankTransactionReference: row.bank_transaction_reference,
    bankConfirmationReference: row.bank_confirmation_reference,
    transferredAt: iso(row.transferred_at),
    releasedAt: iso(row.released_at),
    refundedAt: iso(row.refunded_at),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTransaction(row: CashMarginTxnRow) {
  return {
    id: row.id,
    reference: row.reference,
    ledgerId: row.ledger_id,
    action: row.action,
    amount: num(row.amount),
    currency: row.currency,
    status: row.status,
    initiatedByUserId: row.initiated_by_user_id,
    approvedByUserId: row.approved_by_user_id,
    rejectedByUserId: row.rejected_by_user_id,
    decisionReason: row.decision_reason,
    adapterCode: row.adapter_code,
    environment: row.environment,
    adapterReference: row.adapter_reference,
    adapterStatus: row.adapter_status,
    attemptCount: row.attempt_count,
    lastError: row.last_error,
    requestedAt: row.requested_at,
    approvedAt: row.approved_at,
    executedAt: row.executed_at,
    createdAt: row.created_at,
  };
}

@Injectable()
export class CashMarginService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly legalHolds: LegalHoldService,
  ) {}

  adapterInfo() {
    return {
      adapters: adapterCatalog(),
      integrationMode: (process.env.BANK_INTEGRATION_MODE ?? "SANDBOX").toUpperCase(),
      notice:
        "The sandbox adapter performs no real financial operation. Production financial execution is disabled until an issuer-approved core-banking adapter is configured.",
    };
  }

  private assertIssuer(user: NgelpPrincipal, write = true): string {
    const globalRead = !write && GLOBAL_READ_ROLES.has(user.role);
    if (!user.institutionId && !globalRead) {
      throw new ForbiddenException({
        code: "NO_INSTITUTION_SCOPE",
        detail: "An issuer institution context is required.",
      });
    }
    if (write && !ISSUER_WRITE_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only authorized issuer bank officers may perform cash-margin operations.",
      });
    }
    if (!write && !ISSUER_WRITE_ROLES.has(user.role) && !globalRead) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your role cannot read cash-margin records.",
      });
    }
    return user.institutionId ?? "";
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

  private async findAccount(
    user: NgelpPrincipal,
    by: { accountId?: string; accountNumber?: string },
  ) {
    const issuerId = this.assertIssuer(user, false);
    const global = GLOBAL_READ_ROLES.has(user.role);
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (by.accountId) {
      params.push(by.accountId);
      conditions.push(`id = $${params.length}`);
    } else if (by.accountNumber) {
      const hash = createHash("sha256").update(by.accountNumber.trim()).digest("hex");
      params.push(hash);
      conditions.push(`account_number_hash = $${params.length}`);
    } else {
      throw new BadRequestException({
        code: "ACCOUNT_REQUIRED",
        detail: "Provide an account id or account number.",
      });
    }
    if (!global) {
      params.push(issuerId);
      conditions.push(`issuer_institution_id = $${params.length}`);
    }
    const { rows } = await this.pool.query(
      `SELECT * FROM bank_account WHERE ${conditions.join(" AND ")} LIMIT 1`,
      params,
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "BANK_ACCOUNT_NOT_FOUND",
        detail: "The bank account was not found within your issuer scope.",
      });
    }
    return rows[0] as {
      id: string;
      issuer_institution_id: string;
      applicant_institution_id: string | null;
      application_id: string | null;
      account_number: string;
      account_number_last4: string;
      currency: string;
      status: string;
      verification_status: string;
      account_holder_name: string | null;
      customer_tin: string | null;
      bank_code: string | null;
    };
  }

  async listAccounts(user: NgelpPrincipal) {
    const issuerId = this.assertIssuer(user, false);
    const global = GLOBAL_READ_ROLES.has(user.role);
    const { rows } = await this.pool.query(
      `SELECT id, issuer_institution_id, applicant_institution_id, application_id,
              account_holder_name, account_number_last4, bank_code, currency, status,
              verification_status, verified_at, adapter_code, created_at
       FROM bank_account
       WHERE $1::boolean OR issuer_institution_id = $2
       ORDER BY created_at DESC
       LIMIT 200`,
      [global, issuerId],
    );
    return {
      content: rows.map((row) => ({
        id: row.id,
        issuerInstitutionId: row.issuer_institution_id,
        applicantInstitutionId: row.applicant_institution_id,
        applicationId: row.application_id,
        accountHolderName: row.account_holder_name,
        accountNumberMasked: row.account_number_last4 ? `****${row.account_number_last4}` : "****",
        bankCode: row.bank_code,
        currency: row.currency,
        status: row.status,
        verificationStatus: row.verification_status,
        verifiedAt: row.verified_at,
        adapterCode: row.adapter_code,
        createdAt: row.created_at,
      })),
      totalElements: rows.length,
    };
  }

  async verifyAccount(
    user: NgelpPrincipal,
    input: VerifyBankAccountDto,
    correlationId?: string,
  ) {
    const issuerId = this.assertIssuer(user);
    const adapter = resolveBankAdapter();
    const accountNumber = input.accountNumber.trim();
    const hash = createHash("sha256").update(accountNumber).digest("hex");
    const last4 = accountNumber.slice(-4);

    const result = await adapter.verifyAccount({
      accountNumber,
      accountHolderName: input.accountHolderName,
      customerTin: input.customerTin,
      bankCode: input.bankCode,
      currency: input.currency,
    });

    const accountStatus = result.accountStatus;
    const verificationStatus = result.status === "VERIFIED" ? "VERIFIED" : "FAILED";

    const { rows } = await this.pool.query(
      `INSERT INTO bank_account
         (issuer_institution_id, applicant_institution_id, application_id, account_holder_name,
          account_number, account_number_last4, account_number_hash, bank_code, currency,
          customer_tin, status, verification_status, verified_at, adapter_code, adapter_reference,
          created_by_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (issuer_institution_id, account_number_hash) DO UPDATE SET
         applicant_institution_id = COALESCE(EXCLUDED.applicant_institution_id, bank_account.applicant_institution_id),
         application_id = COALESCE(EXCLUDED.application_id, bank_account.application_id),
         account_holder_name = COALESCE(EXCLUDED.account_holder_name, bank_account.account_holder_name),
         bank_code = COALESCE(EXCLUDED.bank_code, bank_account.bank_code),
         customer_tin = COALESCE(EXCLUDED.customer_tin, bank_account.customer_tin),
         status = EXCLUDED.status,
         verification_status = EXCLUDED.verification_status,
         verified_at = EXCLUDED.verified_at,
         adapter_code = EXCLUDED.adapter_code,
         adapter_reference = EXCLUDED.adapter_reference,
         updated_at = now()
       RETURNING *`,
      [
        issuerId,
        input.applicantInstitutionId ?? null,
        input.applicationId ?? null,
        input.accountHolderName ?? null,
        accountNumber,
        last4,
        hash,
        input.bankCode ?? null,
        (input.currency ?? "ETB").toUpperCase(),
        input.customerTin ?? null,
        accountStatus,
        verificationStatus,
        result.status === "VERIFIED" ? new Date().toISOString() : null,
        adapter.info.code,
        result.reference,
        user.sub,
      ],
    );
    const account = rows[0];

    await this.pool.query(
      `INSERT INTO bank_account_verification
         (issuer_institution_id, bank_account_id, application_id, requested_by_user_id,
          adapter_code, environment, status, account_status, ownership_match, tin_match, result_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        issuerId,
        account.id,
        input.applicationId ?? null,
        user.sub,
        adapter.info.code,
        adapter.info.environment,
        result.status,
        result.accountStatus,
        result.ownershipMatch,
        result.tinMatch,
        result,
      ],
    );

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: issuerId,
      action: "BANK_ACCOUNT_VERIFIED",
      entityType: "bank_account",
      entityId: account.id,
      detail: `${adapter.info.environment} verification ${result.status} for ****${last4}`,
      resultingState: result.status,
      correlationId,
    });

    return {
      accountId: account.id,
      accountNumberMasked: maskAccountNumber(accountNumber),
      status: result.status,
      accountStatus: result.accountStatus,
      ownershipMatch: result.ownershipMatch,
      tinMatch: result.tinMatch,
      adapter: adapter.info,
      reference: result.reference,
      message: result.message,
      verifiedAt: account.verified_at,
    };
  }

  async balanceInquiry(
    user: NgelpPrincipal,
    input: { accountId?: string; accountNumber?: string; currency?: string },
    correlationId?: string,
  ) {
    const account = await this.findAccount(user, input);
    const adapter = resolveBankAdapter();
    const result = await adapter.getBalance({
      accountNumber: account.account_number,
      currency: input.currency ?? account.currency,
    });

    await this.pool.query(
      `INSERT INTO bank_balance_inquiry
         (issuer_institution_id, bank_account_id, requested_by_user_id, adapter_code, environment,
          ledger_balance, available_balance, existing_holds, currency, status, result_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        account.issuer_institution_id,
        account.id,
        user.sub,
        adapter.info.code,
        adapter.info.environment,
        result.ledgerBalance,
        result.availableBalance,
        result.existingHolds,
        result.currency,
        result.status,
        result,
      ],
    );

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: account.issuer_institution_id,
      action: "BANK_BALANCE_INQUIRY",
      entityType: "bank_account",
      entityId: account.id,
      detail: `${adapter.info.environment} balance inquiry ****${account.account_number_last4}`,
      correlationId,
    });

    return {
      accountId: account.id,
      accountNumberMasked: maskAccountNumber(account.account_number),
      status: result.status,
      ledgerBalance: result.ledgerBalance,
      availableBalance: result.availableBalance,
      existingHolds: result.existingHolds,
      currency: result.currency,
      reference: result.reference,
      message: result.message,
      environment: adapter.info.environment,
    };
  }

  async listLedger(user: NgelpPrincipal, query: { status?: string } = {}) {
    const issuerId = this.assertIssuer(user, false);
    const global = GLOBAL_READ_ROLES.has(user.role);
    const params: unknown[] = [global, issuerId];
    let where = `($1::boolean OR l.issuer_institution_id = $2)`;
    if (query.status) {
      params.push(query.status.toUpperCase());
      where += ` AND l.status = $${params.length}`;
    }
    const { rows } = await this.pool.query<CashMarginRow>(
      `SELECT l.*, g.reference AS guarantee_reference, ba.account_number_last4 AS source_account_last4
       FROM cash_margin_ledger l
       LEFT JOIN guarantee g ON g.id = l.guarantee_id
       LEFT JOIN bank_account ba ON ba.id = l.source_account_id
       WHERE ${where}
       ORDER BY l.created_at DESC
       LIMIT 200`,
      params,
    );
    return { content: rows.map(mapLedger), totalElements: rows.length };
  }

  async getLedger(user: NgelpPrincipal, id: string) {
    const issuerId = this.assertIssuer(user, false);
    const global = GLOBAL_READ_ROLES.has(user.role);
    const { rows } = await this.pool.query<CashMarginRow>(
      `SELECT l.*, g.reference AS guarantee_reference, ba.account_number_last4 AS source_account_last4
       FROM cash_margin_ledger l
       LEFT JOIN guarantee g ON g.id = l.guarantee_id
       LEFT JOIN bank_account ba ON ba.id = l.source_account_id
       WHERE l.id = $1 AND ($2::boolean OR l.issuer_institution_id = $3)
       LIMIT 1`,
      [id, global, issuerId],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "CASH_MARGIN_NOT_FOUND",
        detail: "Cash margin ledger record not found in your scope.",
      });
    }
    const txns = await this.pool.query<CashMarginTxnRow>(
      `SELECT * FROM cash_margin_transaction WHERE ledger_id = $1 ORDER BY created_at DESC`,
      [id],
    );
    return {
      ...mapLedger(rows[0]),
      transactions: txns.rows.map(mapTransaction),
    };
  }

  async listTransactions(user: NgelpPrincipal, query: { status?: string } = {}) {
    const issuerId = this.assertIssuer(user, false);
    const global = GLOBAL_READ_ROLES.has(user.role);
    const params: unknown[] = [global, issuerId];
    let where = `($1::boolean OR l.issuer_institution_id = $2)`;
    if (query.status) {
      params.push(query.status.toUpperCase());
      where += ` AND t.status = $${params.length}`;
    }
    const { rows } = await this.pool.query<CashMarginTxnRow & { ledger_reference: string }>(
      `SELECT t.*, l.reference AS ledger_reference
       FROM cash_margin_transaction t
       JOIN cash_margin_ledger l ON l.id = t.ledger_id
       WHERE ${where}
       ORDER BY t.created_at DESC
       LIMIT 200`,
      params,
    );
    return {
      content: rows.map((row) => ({ ...mapTransaction(row), ledgerReference: row.ledger_reference })),
      totalElements: rows.length,
    };
  }

  async getTransaction(user: NgelpPrincipal, id: string) {
    const issuerId = this.assertIssuer(user, false);
    const global = GLOBAL_READ_ROLES.has(user.role);
    const { rows } = await this.pool.query<CashMarginTxnRow & { ledger_reference: string }>(
      `SELECT t.*, l.reference AS ledger_reference
       FROM cash_margin_transaction t
       JOIN cash_margin_ledger l ON l.id = t.ledger_id
       WHERE t.id = $1 AND ($2::boolean OR l.issuer_institution_id = $3)
       LIMIT 1`,
      [id, global, issuerId],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "CASH_MARGIN_TXN_NOT_FOUND",
        detail: "Cash margin transaction not found in your scope.",
      });
    }
    return { ...mapTransaction(rows[0]), ledgerReference: rows[0].ledger_reference };
  }

  async initiate(
    user: NgelpPrincipal,
    input: CreateCashMarginDto,
    idempotencyKey?: string,
    correlationId?: string,
  ) {
    const issuerId = this.assertIssuer(user);
    if (!MAKER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an issuer maker or institution administrator may initiate a cash-margin request.",
      });
    }
    if (idempotencyKey) {
      const existing = await this.pool.query<CashMarginTxnRow>(
        `SELECT * FROM cash_margin_transaction WHERE idempotency_key = $1 LIMIT 1`,
        [idempotencyKey],
      );
      if (existing.rows[0]) {
        return mapTransaction(existing.rows[0]);
      }
    }

    let guaranteeId: string | null = input.guaranteeId ?? null;
    let applicationId: string | null = input.applicationId ?? null;
    let applicantInstitutionId: string | null = null;
    let guaranteeAmount = input.guaranteeAmount ?? 0;
    let currency = (input.currency ?? "ETB").toUpperCase();

    if (guaranteeId) {
      const g = await this.pool.query(
        `SELECT id, application_id, applicant_institution_id, amount, currency, status
         FROM guarantee WHERE id = $1 AND issuer_institution_id = $2 LIMIT 1`,
        [guaranteeId, issuerId],
      );
      if (!g.rows[0]) {
        throw new NotFoundException({
          code: "GUARANTEE_NOT_FOUND",
          detail: "Guarantee not found within your issuer scope.",
        });
      }
      applicationId = applicationId ?? g.rows[0].application_id;
      applicantInstitutionId = g.rows[0].applicant_institution_id;
      guaranteeAmount = input.guaranteeAmount ?? num(g.rows[0].amount);
      currency = (input.currency ?? g.rows[0].currency ?? "ETB").toUpperCase();
    } else if (applicationId) {
      const a = await this.pool.query(
        `SELECT id, applicant_institution_id, amount, currency
         FROM guarantee_application WHERE id = $1 AND issuer_institution_id = $2 LIMIT 1`,
        [applicationId, issuerId],
      );
      if (!a.rows[0]) {
        throw new NotFoundException({
          code: "APPLICATION_NOT_FOUND",
          detail: "Application not found within your issuer scope.",
        });
      }
      applicantInstitutionId = a.rows[0].applicant_institution_id;
      guaranteeAmount = input.guaranteeAmount ?? num(a.rows[0].amount);
      currency = (input.currency ?? a.rows[0].currency ?? "ETB").toUpperCase();
    } else {
      throw new BadRequestException({
        code: "GUARANTEE_OR_APPLICATION_REQUIRED",
        detail: "Link the cash margin to a guarantee or application.",
      });
    }

    const account = await this.findAccount(user, { accountId: input.sourceAccountId });
    if (account.issuer_institution_id !== issuerId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The source account belongs to another issuer.",
      });
    }
    if (account.verification_status !== "VERIFIED" || account.status !== "ACTIVE") {
      throw new ConflictException({
        code: "ACCOUNT_NOT_VERIFIED",
        detail: "Verify an active bank account before initiating a cash-margin transaction.",
      });
    }

    const marginAmount = computeMarginAmount(
      guaranteeAmount,
      input.marginPercentage,
      input.marginAmount,
    );
    const action =
      input.method === CASH_MARGIN_METHODS.TRANSFER_TO_CASH_MARGIN_ACCOUNT
        ? CASH_MARGIN_ACTIONS.TRANSFER
        : CASH_MARGIN_ACTIONS.HOLD;

    const result = await this.withTransaction(async (client) => {
      const seqRes = await client.query<{ seq: string }>(
        "SELECT nextval('seq_cm_ledger')::text AS seq",
      );
      const ledgerRef = `CM-${new Date().getFullYear()}-${seqRes.rows[0].seq.padStart(6, "0")}`;

      const ledgerRes = await client.query<CashMarginRow>(
        `INSERT INTO cash_margin_ledger
           (reference, guarantee_id, application_id, applicant_institution_id, issuer_institution_id,
            source_account_id, margin_account_reference, guarantee_amount, margin_percentage,
            margin_amount, currency, method, status, created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'INITIATED',$13)
         RETURNING *`,
        [
          ledgerRef,
          guaranteeId,
          applicationId,
          applicantInstitutionId,
          issuerId,
          account.id,
          input.marginAccountReference ?? null,
          guaranteeAmount,
          input.marginPercentage ?? null,
          marginAmount,
          currency,
          input.method,
          user.sub,
        ],
      );
      const ledger = ledgerRes.rows[0];

      const txnSeq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_cm_txn')::text AS seq",
      );
      const txnRef = `CMT-${new Date().getFullYear()}-${txnSeq.rows[0].seq.padStart(6, "0")}`;
      const txnRes = await client.query<CashMarginTxnRow>(
        `INSERT INTO cash_margin_transaction
           (reference, ledger_id, action, amount, currency, status, initiated_by_user_id,
            idempotency_key, adapter_code, environment)
         VALUES ($1,$2,$3,$4,$5,'PENDING_APPROVAL',$6,$7,$8,$9)
         RETURNING *`,
        [
          txnRef,
          ledger.id,
          action,
          marginAmount,
          currency,
          user.sub,
          idempotencyKey ?? null,
          resolveBankAdapter().info.code,
          resolveBankAdapter().info.environment,
        ],
      );

      await client.query(
        `UPDATE cash_margin_ledger SET status = 'PENDING_APPROVAL', updated_at = now() WHERE id = $1`,
        [ledger.id],
      );

      if (applicationId) {
        const existing = await client.query(
          `SELECT id FROM collateral_record WHERE application_id = $1 ORDER BY created_at DESC LIMIT 1`,
          [applicationId],
        );
        if (existing.rows[0]) {
          await client.query(
            `UPDATE collateral_record
             SET required_amount = $2, currency = $3, status = 'PENDING', updated_at = now()
             WHERE id = $1`,
            [existing.rows[0].id, marginAmount, currency],
          );
        } else {
          await client.query(
            `INSERT INTO collateral_record
               (application_id, institution_id, collateral_type, required_amount, currency, status)
             VALUES ($1,$2,'CASH_MARGIN',$3,$4,'PENDING')`,
            [applicationId, issuerId, marginAmount, currency],
          );
        }
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: issuerId,
          action: "CASH_MARGIN_INITIATED",
          entityType: "cash_margin_transaction",
          entityId: txnRes.rows[0].id,
          detail: `${ledgerRef} ${action} ${currency} ${marginAmount}`,
          previousState: "INITIATED",
          resultingState: "PENDING_APPROVAL",
          correlationId,
        },
        client,
      );

      return { ledger, txn: txnRes.rows[0] };
    });

    await this.notifications.emitForInstitution(issuerId, {
      category: "workflow",
      title: "Cash-margin approval required",
      message: `${result.txn.reference} ${action} of ${currency} ${marginAmount.toLocaleString()} is awaiting checker/approver authorization.`,
      href: `/bank/cash-margin/${result.ledger.id}`,
      entityType: "cash_margin_transaction",
      entityId: result.txn.id,
    });

    return {
      ledger: mapLedger(result.ledger),
      transaction: mapTransaction(result.txn),
    };
  }

  async decide(
    user: NgelpPrincipal,
    transactionId: string,
    input: CashMarginDecisionDto,
    correlationId?: string,
  ) {
    const issuerId = this.assertIssuer(user);
    if (!APPROVER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an issuer checker, approver, or institution administrator may authorize cash-margin transactions.",
      });
    }

    const txnRes = await this.pool.query<CashMarginTxnRow & { issuer_institution_id: string }>(
      `SELECT t.*, l.issuer_institution_id
       FROM cash_margin_transaction t
       JOIN cash_margin_ledger l ON l.id = t.ledger_id
       WHERE t.id = $1 AND l.issuer_institution_id = $2
       LIMIT 1`,
      [transactionId, issuerId],
    );
    const txn = txnRes.rows[0];
    if (!txn) {
      throw new NotFoundException({
        code: "CASH_MARGIN_TXN_NOT_FOUND",
        detail: "Cash-margin transaction not found within your issuer scope.",
      });
    }
    if (!["PENDING_APPROVAL", "RELEASE_REQUESTED"].includes(txn.status)) {
      throw new ConflictException({
        code: "CASH_MARGIN_NOT_PENDING",
        detail: `Transaction ${txn.reference} is ${txn.status} and cannot be decided.`,
      });
    }
    assertSeparationOfDuties(txn.initiated_by_user_id, user.sub);

    if (input.decision === "REJECT") {
      await this.withTransaction(async (client) => {
        await client.query(
          `UPDATE cash_margin_transaction
           SET status = 'REJECTED', rejected_by_user_id = $2, decision_reason = $3, updated_at = now()
           WHERE id = $1`,
          [txn.id, user.sub, input.reason?.slice(0, 1000) ?? null],
        );
        await client.query(
          `UPDATE cash_margin_ledger SET status = $2, updated_at = now() WHERE id = $1`,
          [txn.ledger_id, fallbackLedgerStatus(txn.action)],
        );
        await this.audit.record(
          {
            actorEmail: user.email,
            actorUserId: user.sub,
            institutionId: issuerId,
            action: "CASH_MARGIN_REJECTED",
            entityType: "cash_margin_transaction",
            entityId: txn.id,
            detail: input.reason ?? "Rejected by authorized officer",
            previousState: txn.status,
            resultingState: "REJECTED",
            correlationId,
          },
          client,
        );
      });
      await this.notifications.emitForInstitution(issuerId, {
        category: "workflow",
        title: "Cash-margin request rejected",
        message: `${txn.reference} was rejected.`,
        href: `/bank/cash-margin/${txn.ledger_id}`,
        entityType: "cash_margin_transaction",
        entityId: txn.id,
      });
      return this.getTransaction(user, txn.id);
    }

    const adapter = resolveBankAdapter();
    if (adapter.info.environment === "UNAVAILABLE") {
      throw new ServiceUnavailableException({
        code: "BANK_INTEGRATION_UNAVAILABLE",
        title: "Bank integration unavailable",
        detail: adapter.info.notice,
      });
    }

    const accountRes = await this.pool.query<{ account_number: string; currency: string }>(
      `SELECT ba.account_number, ba.currency
       FROM cash_margin_ledger l
       JOIN bank_account ba ON ba.id = l.source_account_id
       WHERE l.id = $1 LIMIT 1`,
      [txn.ledger_id],
    );
    const account = accountRes.rows[0];
    if (!account) {
      throw new ConflictException({
        code: "SOURCE_ACCOUNT_MISSING",
        detail: "The source bank account for this cash-margin request is missing.",
      });
    }

    // Eligibility is re-checked inside the authorization transaction. Locking the
    // guarantee row serializes this authorization against legal-hold activation.
    await this.withTransaction(async (client) => {
      if (txn.action === "RELEASE" || txn.action === "REFUND") {
        const ledgerRes = await client.query<{
          guarantee_id: string | null;
          guarantee_status: string | null;
        }>(
          `SELECT l.guarantee_id, g.status AS guarantee_status
           FROM cash_margin_ledger l
           LEFT JOIN guarantee g ON g.id = l.guarantee_id
           WHERE l.id = $1 LIMIT 1`,
          [txn.ledger_id],
        );
        const ledger = ledgerRes.rows[0];
        if (!ledger) {
          throw new NotFoundException({
            code: "CASH_MARGIN_NOT_FOUND",
            detail: "Cash margin ledger record not found.",
          });
        }
        await this.legalHolds.assertNoActiveHold(client, ledger.guarantee_id);
        const claims = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM claim
           WHERE guarantee_id = $1 AND status NOT IN ('REJECTED','CLOSED','SETTLED','CANCELLED')`,
          [ledger.guarantee_id],
        );
        const disputes = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM dispute
           WHERE guarantee_id = $1 AND status IN ('OPEN','UNDER_REVIEW','APPEALED')`,
          [ledger.guarantee_id],
        );
        assertReleaseAllowed({
          guaranteeStatus: ledger.guarantee_status,
          activeClaims: Number(claims.rows[0]?.count ?? 0),
          openDisputes: Number(disputes.rows[0]?.count ?? 0),
          legalHold: false,
        });
      }

      await client.query(
        `UPDATE cash_margin_transaction
         SET status = 'APPROVED', approved_by_user_id = $2, approved_at = now(),
             decision_reason = $3, updated_at = now()
         WHERE id = $1`,
        [txn.id, user.sub, input.reason?.slice(0, 1000) ?? null],
      );
      await client.query(
        `UPDATE cash_margin_transaction
         SET status = 'PROCESSING', attempt_count = attempt_count + 1, updated_at = now()
         WHERE id = $1`,
        [txn.id],
      );
      await client.query(
        `UPDATE cash_margin_ledger SET status = 'PROCESSING', updated_at = now() WHERE id = $1`,
        [txn.ledger_id],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: issuerId,
          action: "CASH_MARGIN_AUTHORIZED",
          entityType: "cash_margin_transaction",
          entityId: txn.id,
          detail: `${txn.action} ${txn.currency} ${num(txn.amount)} authorized for adapter execution`,
          previousState: txn.status,
          resultingState: "PROCESSING",
          correlationId,
        },
        client,
      );
    });

    let execution;
    try {
      execution = await adapter.executeTransaction({
        action: txn.action as "TRANSFER" | "HOLD" | "RELEASE" | "REFUND",
        amount: num(txn.amount),
        currency: txn.currency,
        sourceAccountNumber: account.account_number,
        idempotencyKey: txn.reference,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Bank adapter execution failed.";
      await this.pool.query(
        `UPDATE cash_margin_transaction
         SET status = 'FAILED', last_error = $2, adapter_status = 'ERROR', updated_at = now()
         WHERE id = $1`,
        [txn.id, message.slice(0, 1000)],
      );
      await this.pool.query(
        `UPDATE cash_margin_ledger SET status = $2, updated_at = now() WHERE id = $1`,
        [txn.ledger_id, fallbackLedgerStatus(txn.action)],
      );
      await this.audit.record({
        actorEmail: user.email,
        actorUserId: user.sub,
        institutionId: issuerId,
        action: "CASH_MARGIN_EXECUTION_FAILED",
        entityType: "cash_margin_transaction",
        entityId: txn.id,
        detail: message,
        previousState: "PROCESSING",
        resultingState: "FAILED",
        correlationId,
      });
      throw new ServiceUnavailableException({
        code: "BANK_EXECUTION_FAILED",
        title: "Bank execution did not confirm",
        detail:
          "The transaction was not marked successful. Reconcile the transaction status with the bank before retrying.",
      });
    }

    const succeeded = execution.status === "SUCCESS";
    const pending = execution.status === "PENDING";
    const ledgerStatus = succeeded
      ? successLedgerStatus(txn.action)
      : pending
        ? "PROCESSING"
        : fallbackLedgerStatus(txn.action);

    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE cash_margin_transaction
         SET status = $2, adapter_reference = $3, adapter_status = $4,
             last_error = $5, executed_at = $6, updated_at = now()
         WHERE id = $1`,
        [
          txn.id,
          succeeded ? "SUCCESS" : pending ? "PROCESSING" : "FAILED",
          execution.bankReference,
          execution.status,
          succeeded ? null : execution.message.slice(0, 1000),
          succeeded ? new Date().toISOString() : null,
        ],
      );
      await client.query(
        `UPDATE cash_margin_ledger
         SET status = $2,
             bank_transaction_reference = COALESCE($3, bank_transaction_reference),
             bank_confirmation_reference = COALESCE($4, bank_confirmation_reference),
             transferred_at = CASE WHEN $5 THEN now() ELSE transferred_at END,
             released_at = CASE WHEN $6 THEN now() ELSE released_at END,
             refunded_at = CASE WHEN $7 THEN now() ELSE refunded_at END,
             updated_at = now()
         WHERE id = $1`,
        [
          txn.ledger_id,
          ledgerStatus,
          execution.bankReference,
          execution.confirmationReference ?? null,
          succeeded && (txn.action === "TRANSFER" || txn.action === "HOLD"),
          succeeded && txn.action === "RELEASE",
          succeeded && txn.action === "REFUND",
        ],
      );

      if (succeeded && (txn.action === "TRANSFER" || txn.action === "HOLD")) {
        await client.query(
          `UPDATE collateral_record cr
           SET confirmed_amount = $2, bank_reference = $3, status = 'CONFIRMED',
               confirmed_by = $4, confirmed_at = now(), updated_at = now()
           FROM cash_margin_ledger l
           WHERE l.id = $1 AND cr.application_id = l.application_id`,
          [txn.ledger_id, num(txn.amount), execution.bankReference, user.sub],
        );
        await client.query(
          `UPDATE guarantee_application ga
           SET collateral_status = 'CONFIRMED', updated_at = now()
           FROM cash_margin_ledger l
           WHERE l.id = $1 AND ga.id = l.application_id`,
          [txn.ledger_id],
        );
      }

      if (succeeded && (txn.action === "RELEASE" || txn.action === "REFUND")) {
        await client.query(
          `UPDATE collateral_record cr
           SET status = 'RELEASED', updated_at = now()
           FROM cash_margin_ledger l
           WHERE l.id = $1 AND cr.application_id = l.application_id`,
          [txn.ledger_id],
        );
      }

      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: issuerId,
          action: succeeded
            ? "CASH_MARGIN_EXECUTED"
            : pending
              ? "CASH_MARGIN_PENDING_CONFIRMATION"
              : "CASH_MARGIN_EXECUTION_FAILED",
          entityType: "cash_margin_transaction",
          entityId: txn.id,
          detail: `${execution.bankReference}: ${execution.message}`,
          previousState: "PROCESSING",
          resultingState: succeeded ? "SUCCESS" : pending ? "PROCESSING" : "FAILED",
          correlationId,
        },
        client,
      );
    });

    await this.notifications.emitForInstitution(issuerId, {
      category: "workflow",
      title: succeeded ? "Cash margin confirmed by bank adapter" : "Cash margin not confirmed",
      message: `${txn.reference}: ${execution.message}`,
      href: `/bank/cash-margin/${txn.ledger_id}`,
      entityType: "cash_margin_transaction",
      entityId: txn.id,
    });

    return this.getTransaction(user, txn.id);
  }

  async requestRelease(
    user: NgelpPrincipal,
    ledgerId: string,
    input: ReleaseCashMarginDto,
    correlationId?: string,
  ) {
    const issuerId = this.assertIssuer(user);
    if (!MAKER_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Only an issuer maker or institution administrator may request release.",
      });
    }
    const ledgerRes = await this.pool.query<CashMarginRow>(
      `SELECT l.*, g.status AS guarantee_status
       FROM cash_margin_ledger l
       LEFT JOIN guarantee g ON g.id = l.guarantee_id
       WHERE l.id = $1 AND l.issuer_institution_id = $2
       LIMIT 1`,
      [ledgerId, issuerId],
    );
    const ledger = ledgerRes.rows[0] as (CashMarginRow & { guarantee_status?: string }) | undefined;
    if (!ledger) {
      throw new NotFoundException({
        code: "CASH_MARGIN_NOT_FOUND",
        detail: "Cash margin ledger record not found within your issuer scope.",
      });
    }
    if (!["TRANSFERRED", "BLOCKED", "SUCCESS"].includes(ledger.status)) {
      throw new ConflictException({
        code: "CASH_MARGIN_NOT_RELEASABLE",
        detail: `Cash margin is ${ledger.status} and cannot be released.`,
      });
    }

    const claims = await this.pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM claim
       WHERE guarantee_id = $1 AND status NOT IN ('REJECTED','CLOSED','SETTLED','CANCELLED')`,
      [ledger.guarantee_id],
    );
    const disputes = await this.pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM dispute
       WHERE guarantee_id = $1 AND status IN ('OPEN','UNDER_REVIEW','APPEALED')`,
      [ledger.guarantee_id],
    );
    assertReleaseAllowed({
      guaranteeStatus: ledger.guarantee_status ?? "RELEASED",
      activeClaims: Number(claims.rows[0]?.count ?? 0),
      openDisputes: Number(disputes.rows[0]?.count ?? 0),
      legalHold: await this.legalHolds.hasActiveHold(ledger.guarantee_id),
    });

    const action =
      ledger.method === CASH_MARGIN_METHODS.TRANSFER_TO_CASH_MARGIN_ACCOUNT
        ? CASH_MARGIN_ACTIONS.REFUND
        : CASH_MARGIN_ACTIONS.RELEASE;

    const result = await this.withTransaction(async (client) => {
      const seq = await client.query<{ seq: string }>("SELECT nextval('seq_cm_txn')::text AS seq");
      const txnRef = `CMT-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const txnRes = await client.query<CashMarginTxnRow>(
        `INSERT INTO cash_margin_transaction
           (reference, ledger_id, action, amount, currency, status, initiated_by_user_id,
            decision_reason, adapter_code, environment)
         VALUES ($1,$2,$3,$4,$5,'RELEASE_REQUESTED',$6,$7,$8,$9)
         RETURNING *`,
        [
          txnRef,
          ledger.id,
          action,
          num(ledger.margin_amount),
          ledger.currency,
          user.sub,
          input.reason.slice(0, 1000),
          resolveBankAdapter().info.code,
          resolveBankAdapter().info.environment,
        ],
      );
      await client.query(
        `UPDATE cash_margin_ledger SET status = 'RELEASE_REQUESTED', updated_at = now() WHERE id = $1`,
        [ledger.id],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: issuerId,
          action: "CASH_MARGIN_RELEASE_REQUESTED",
          entityType: "cash_margin_transaction",
          entityId: txnRes.rows[0].id,
          detail: `${action} requested: ${input.reason}`,
          previousState: ledger.status,
          resultingState: "RELEASE_REQUESTED",
          correlationId,
        },
        client,
      );
      return txnRes.rows[0];
    });

    await this.notifications.emitForInstitution(issuerId, {
      category: "workflow",
      title: "Cash-margin release awaiting authorization",
      message: `${result.reference} ${action} of ${ledger.currency} ${num(ledger.margin_amount).toLocaleString()} awaits checker/approver authorization.`,
      href: `/bank/cash-margin/${ledger.id}`,
      entityType: "cash_margin_transaction",
      entityId: result.id,
    });

    return mapTransaction(result);
  }

  async reconcile(
    user: NgelpPrincipal,
    transactionId: string,
    correlationId?: string,
  ) {
    const issuerId = this.assertIssuer(user, false);
    const global = GLOBAL_READ_ROLES.has(user.role);
    const txnRes = await this.pool.query<CashMarginTxnRow & { issuer_institution_id: string }>(
      `SELECT t.*, l.issuer_institution_id
       FROM cash_margin_transaction t
       JOIN cash_margin_ledger l ON l.id = t.ledger_id
       WHERE t.id = $1 AND ($2::boolean OR l.issuer_institution_id = $3)
       LIMIT 1`,
      [transactionId, global, issuerId],
    );
    const txn = txnRes.rows[0];
    if (!txn) {
      throw new NotFoundException({
        code: "CASH_MARGIN_TXN_NOT_FOUND",
        detail: "Cash-margin transaction not found within your scope.",
      });
    }
    if (!txn.adapter_reference) {
      throw new ConflictException({
        code: "NO_BANK_REFERENCE",
        detail: "This transaction has no bank reference to reconcile.",
      });
    }
    const adapter = resolveBankAdapter();
    const status = await adapter.getTransactionStatus(txn.adapter_reference);
    if (status.status === "SUCCESS" && txn.status !== "SUCCESS") {
      await this.withTransaction(async (client) => {
        await client.query(
          `UPDATE cash_margin_transaction
           SET status = 'SUCCESS', adapter_status = $2, executed_at = now(), last_error = NULL, updated_at = now()
           WHERE id = $1`,
          [txn.id, status.status],
        );
        await client.query(
          `UPDATE cash_margin_ledger SET status = $2, updated_at = now() WHERE id = $1`,
          [txn.ledger_id, successLedgerStatus(txn.action)],
        );
      });
    } else if (status.status === "FAILED" && txn.status !== "FAILED") {
      await this.withTransaction(async (client) => {
        await client.query(
          `UPDATE cash_margin_transaction
           SET status = 'FAILED', adapter_status = $2, last_error = $3, updated_at = now()
           WHERE id = $1`,
          [txn.id, status.status, status.message.slice(0, 1000)],
        );
        await client.query(
          `UPDATE cash_margin_ledger SET status = $2, updated_at = now() WHERE id = $1`,
          [txn.ledger_id, fallbackLedgerStatus(txn.action)],
        );
      });
    }
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: txn.issuer_institution_id,
      action: "CASH_MARGIN_RECONCILED",
      entityType: "cash_margin_transaction",
      entityId: txn.id,
      detail: status.message,
      resultingState: status.status,
      correlationId,
    });
    return this.getTransaction(user, txn.id);
  }
}
