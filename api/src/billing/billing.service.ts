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
  CreateFeeTransactionDto,
  CreateRefundDto,
  CreateTariffDto,
  FeePreviewQueryDto,
  FinancialReportQueryDto,
  FinancialTransactionQueryDto,
  GenerateInvoiceDto,
  InvoiceQueryDto,
  RecordSettlementDto,
  RefundDecisionDto,
  ReverseSettlementDto,
  SettleSettlementDto,
  TariffDecisionDto,
  VerifySettlementDto,
  VoidInvoiceDto,
} from "./billing.dto";
import {
  assertInvoiceTransition,
  assertRefundTransition,
  assertSettlementTransition,
  assertTariffTransition,
  computeTariffAmount,
  deriveInvoiceStatus,
  roundMoney,
} from "./billing-state";

const GLOBAL_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
  "SYSTEM_FINANCE_MANAGER",
]);

const PLATFORM_BILLING_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "SYSTEM_FINANCE_MANAGER",
]);
const INSTITUTION_BILLING_ROLES = new Set([
  "INSTITUTION_ADMIN",
  "ISSUER_APPROVER",
]);
const READ_ROLES = new Set([
  "PLATFORM_OPERATOR",
  "REGULATOR",
  "PLATFORM_AUDITOR",
  "SYSTEM_FINANCE_MANAGER",
  "INSTITUTION_ADMIN",
  "ISSUER_APPROVER",
  "ISSUER_CHECKER",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface TariffRow {
  id: string;
  code: string;
  name: string;
  version_no: number;
  product_code: string | null;
  institution_type?: string | null;
  fee_type: string;
  fee_category?: string | null;
  calculation: string;
  rate_percent: string | null;
  flat_amount: string | null;
  min_amount: string | null;
  max_amount: string | null;
  tax_rate_percent?: string | number | null;
  currency: string;
  status: string;
  effective_from: string;
  effective_to: string | null;
  created_by_user_id?: string | null;
  reviewed_by_user_id?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  approved_by_user_id: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

interface InvoiceRow {
  id: string;
  reference: string;
  invoice_number: string;
  institution_id: string;
  period_month: string;
  currency: string;
  subtotal: string;
  tax_amount: string;
  total_amount: string;
  amount_paid: string;
  status: string;
  due_date: string | null;
  issued_at: string | null;
  paid_at: string | null;
  notes: string | null;
  created_by_user_id: string;
  issued_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  institution_name?: string | null;
  created_by_name?: string | null;
  line_count?: string | number;
}

interface SettlementRow {
  id: string;
  reference: string;
  invoice_id: string;
  institution_id: string;
  amount: string;
  currency: string;
  settlement_mode: string;
  payment_reference: string;
  payment_method: string;
  bank_confirmation_ref: string | null;
  status: string;
  idempotency_key: string | null;
  recorded_by_user_id: string;
  verified_by_user_id: string | null;
  verified_at: string | null;
  settled_at: string | null;
  reversal_reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  invoice_number?: string | null;
  institution_name?: string | null;
  recorded_by_name?: string | null;
  verified_by_name?: string | null;
}

function mapTariff(row: TariffRow) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    versionNo: row.version_no,
    productCode: row.product_code,
    institutionType: row.institution_type ?? null,
    feeType: row.fee_type,
    feeCategory: row.fee_category ?? row.fee_type,
    calculation: row.calculation,
    ratePercent: row.rate_percent == null ? null : Number(row.rate_percent),
    flatAmount: row.flat_amount == null ? null : Number(row.flat_amount),
    minAmount: row.min_amount == null ? null : Number(row.min_amount),
    maxAmount: row.max_amount == null ? null : Number(row.max_amount),
    taxRatePercent: row.tax_rate_percent == null ? 0 : Number(row.tax_rate_percent),
    currency: row.currency,
    status: row.status,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    createdByUserId: row.created_by_user_id ?? null,
    reviewedByUserId: row.reviewed_by_user_id ?? null,
    reviewedAt: row.reviewed_at ?? null,
    rejectionReason: row.rejection_reason ?? null,
    approvedByUserId: row.approved_by_user_id,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInvoice(row: InvoiceRow) {
  return {
    id: row.id,
    reference: row.reference,
    invoiceNumber: row.invoice_number,
    institutionId: row.institution_id,
    institutionName: row.institution_name ?? null,
    periodMonth: row.period_month,
    currency: row.currency,
    subtotal: Number(row.subtotal),
    taxAmount: Number(row.tax_amount),
    totalAmount: Number(row.total_amount),
    amountPaid: Number(row.amount_paid),
    outstandingAmount: roundMoney(Number(row.total_amount) - Number(row.amount_paid)),
    status: row.status,
    dueDate: row.due_date,
    issuedAt: row.issued_at,
    paidAt: row.paid_at,
    notes: row.notes,
    createdByUserId: row.created_by_user_id,
    createdByName: row.created_by_name ?? null,
    issuedByUserId: row.issued_by_user_id,
    lineCount: row.line_count == null ? undefined : Number(row.line_count),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSettlement(row: SettlementRow) {
  return {
    id: row.id,
    reference: row.reference,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number ?? null,
    institutionId: row.institution_id,
    institutionName: row.institution_name ?? null,
    amount: Number(row.amount),
    currency: row.currency,
    settlementMode: row.settlement_mode,
    paymentReference: row.payment_reference,
    paymentMethod: row.payment_method,
    bankConfirmationRef: row.bank_confirmation_ref,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    recordedByUserId: row.recorded_by_user_id,
    recordedByName: row.recorded_by_name ?? null,
    verifiedByUserId: row.verified_by_user_id,
    verifiedByName: row.verified_by_name ?? null,
    verifiedAt: row.verified_at,
    settledAt: row.settled_at,
    reversalReason: row.reversal_reason,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const INVOICE_SELECT = `
  SELECT inv.*, i.legal_name AS institution_name, u.full_name AS created_by_name,
         (SELECT count(*) FROM invoice_line il WHERE il.invoice_id = inv.id) AS line_count
  FROM invoice inv
  JOIN institution i ON i.id = inv.institution_id
  LEFT JOIN platform_user u ON u.id = inv.created_by_user_id
`;

const SETTLEMENT_SELECT = `
  SELECT cs.*, inv.invoice_number, i.legal_name AS institution_name,
         ru.full_name AS recorded_by_name, vu.full_name AS verified_by_name
  FROM commission_settlement cs
  JOIN invoice inv ON inv.id = cs.invoice_id
  JOIN institution i ON i.id = cs.institution_id
  LEFT JOIN platform_user ru ON ru.id = cs.recorded_by_user_id
  LEFT JOIN platform_user vu ON vu.id = cs.verified_by_user_id
`;

@Injectable()
export class BillingService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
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

  private async resolveTariff(
    feeType: string,
    productCode: string | null,
    asOf: string,
    db: Pool | PoolClient = this.pool,
  ): Promise<TariffRow | null> {
    const { rows } = await db.query<TariffRow>(
      `SELECT * FROM tariff_schedule
       WHERE fee_type = $1
         AND status = 'ACTIVE'
         AND effective_from <= $2::date
         AND (effective_to IS NULL OR effective_to >= $2::date)
         AND (product_code IS NULL OR product_code = $3)
       ORDER BY (product_code IS NOT NULL) DESC, effective_from DESC, version_no DESC
       LIMIT 1`,
      [feeType, asOf, productCode],
    );
    return rows[0] ?? null;
  }

  async listTariffs(user: NgelpPrincipal) {
    this.assertRole(user, READ_ROLES, "Tariff access is restricted.");
    const { rows } = await this.pool.query<TariffRow>(
      `SELECT * FROM tariff_schedule ORDER BY fee_type, code, version_no DESC`,
    );
    return { content: rows.map(mapTariff), totalElements: rows.length };
  }

  async createTariff(
    user: NgelpPrincipal,
    input: CreateTariffDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a platform operator may configure a tariff.",
    );
    if (input.calculation === "FLAT" && input.flatAmount == null) {
      throw new BadRequestException({
        code: "FLAT_AMOUNT_REQUIRED",
        detail: "A flat tariff requires flatAmount.",
      });
    }
    if (input.calculation !== "FLAT" && input.ratePercent == null) {
      throw new BadRequestException({
        code: "RATE_REQUIRED",
        detail: "A percentage tariff requires ratePercent.",
      });
    }
    if (
      input.minAmount != null &&
      input.maxAmount != null &&
      input.maxAmount < input.minAmount
    ) {
      throw new BadRequestException({
        code: "INVALID_TARIFF_RANGE",
        detail: "maxAmount cannot be lower than minAmount.",
      });
    }
    const effectiveFrom = input.effectiveFrom ?? new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) {
      throw new BadRequestException({
        code: "INVALID_EFFECTIVE_DATE",
        detail: "effectiveFrom must be an ISO date (YYYY-MM-DD).",
      });
    }
    const code = input.code.trim().toUpperCase();

    const created = await this.withTransaction(async (client) => {
      const prior = await client.query<{ version_no: number }>(
        "SELECT max(version_no) AS version_no FROM tariff_schedule WHERE code = $1",
        [code],
      );
      const versionNo = Number(prior.rows[0]?.version_no ?? 0) + 1;
      const { rows } = await client.query<TariffRow>(
        `INSERT INTO tariff_schedule
           (code, name, version_no, product_code, institution_type, fee_type, fee_category,
            calculation, rate_percent, flat_amount, min_amount, max_amount, tax_rate_percent,
            currency, status, effective_from, effective_to, created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,'PENDING_APPROVAL',$14,$15,$16)
         RETURNING *`,
        [
          code,
          input.name.trim(),
          versionNo,
          input.productCode?.trim() || null,
          input.institutionType?.trim() || null,
          input.feeType,
          input.calculation,
          input.ratePercent ?? null,
          input.flatAmount ?? null,
          input.minAmount ?? null,
          input.maxAmount ?? null,
          input.taxRatePercent ?? 0,
          (input.currency ?? "ETB").toUpperCase(),
          effectiveFrom,
          input.effectiveTo ?? null,
          user.sub,
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: "TARIFF_PROPOSED",
          entityType: "tariff_schedule",
          entityId: rows[0].id,
          detail: `${code} v${versionNo} ${input.calculation} (${input.feeType}) submitted for approval`,
          resultingState: "PENDING_APPROVAL",
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return mapTariff(created);
  }

  async decideTariff(
    user: NgelpPrincipal,
    tariffId: string,
    input: TariffDecisionDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a System Finance Manager or Platform Operator may approve tariffs.",
    );
    if (!UUID_REGEX.test(tariffId)) {
      throw new BadRequestException({
        code: "INVALID_TARIFF_ID",
        detail: "A valid tariff id is required.",
      });
    }
    const existingRes = await this.pool.query<TariffRow>(
      "SELECT * FROM tariff_schedule WHERE id = $1 LIMIT 1",
      [tariffId],
    );
    const tariff = existingRes.rows[0];
    if (!tariff) {
      throw new NotFoundException({
        code: "TARIFF_NOT_FOUND",
        detail: "Tariff schedule not found.",
      });
    }
    if (tariff.created_by_user_id && tariff.created_by_user_id === user.sub) {
      throw new ForbiddenException({
        code: "SEPARATION_OF_DUTIES_VIOLATION",
        detail: "The officer who proposed a tariff version cannot approve or reject it.",
      });
    }
    const targetStatus = input.decision === "APPROVE" ? "ACTIVE" : "REJECTED";
    assertTariffTransition(tariff.status, targetStatus);

    const updated = await this.withTransaction(async (client) => {
      if (targetStatus === "ACTIVE") {
        await client.query(
          `UPDATE tariff_schedule
           SET status = 'RETIRED',
               effective_to = COALESCE(effective_to, ($2::date - interval '1 day')::date),
               updated_at = now()
           WHERE code = $1 AND status = 'ACTIVE' AND id <> $3`,
          [tariff.code, tariff.effective_from, tariff.id],
        );
      }
      const { rows } = await client.query<TariffRow>(
        `UPDATE tariff_schedule
         SET status = $2,
             reviewed_by_user_id = $3,
             reviewed_at = now(),
             approved_by_user_id = CASE WHEN $2 = 'ACTIVE' THEN $3 ELSE approved_by_user_id END,
             approved_at = CASE WHEN $2 = 'ACTIVE' THEN now() ELSE approved_at END,
             rejection_reason = CASE WHEN $2 = 'REJECTED' THEN $4 ELSE rejection_reason END,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [tariff.id, targetStatus, user.sub, input.reason?.trim() || null],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: user.institutionId,
          action: targetStatus === "ACTIVE" ? "TARIFF_APPROVED" : "TARIFF_REJECTED",
          entityType: "tariff_schedule",
          entityId: tariff.id,
          detail: `${tariff.code} v${tariff.version_no} ${targetStatus.toLowerCase()}${input.reason ? `: ${input.reason.trim()}` : ""}`,
          previousState: tariff.status,
          resultingState: targetStatus,
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return mapTariff(updated);
  }

  async retireTariff(
    user: NgelpPrincipal,
    tariffId: string,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a platform operator may retire a tariff.",
    );
    if (!UUID_REGEX.test(tariffId)) {
      throw new BadRequestException({
        code: "INVALID_TARIFF_ID",
        detail: "A valid tariff id is required.",
      });
    }
    const { rows } = await this.pool.query<TariffRow>(
      `UPDATE tariff_schedule
       SET status = 'RETIRED', effective_to = COALESCE(effective_to, CURRENT_DATE),
           updated_at = now()
       WHERE id = $1 AND status <> 'RETIRED'
       RETURNING *`,
      [tariffId],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "TARIFF_NOT_FOUND",
        detail: "Active tariff not found.",
      });
    }
    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.sub,
      institutionId: user.institutionId,
      action: "TARIFF_RETIRED",
      entityType: "tariff_schedule",
      entityId: tariffId,
      detail: `${rows[0].code} v${rows[0].version_no} retired`,
      previousState: "ACTIVE",
      resultingState: "RETIRED",
      correlationId,
    });
    return mapTariff(rows[0]);
  }

  async previewFee(user: NgelpPrincipal, query: FeePreviewQueryDto) {
    this.assertRole(user, READ_ROLES, "Fee preview access is restricted.");
    const baseAmount = Number(query.baseAmount);
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
      throw new BadRequestException({
        code: "INVALID_FEE_BASE",
        detail: "baseAmount must be a positive number.",
      });
    }
    const asOf = query.asOf ?? new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
      throw new BadRequestException({
        code: "INVALID_AS_OF_DATE",
        detail: "asOf must be an ISO date (YYYY-MM-DD).",
      });
    }
    const feeType = (query.feeType ?? "ISSUANCE_EXCHANGE_FEE").toUpperCase();
    const tariff = await this.resolveTariff(
      feeType,
      query.productCode?.trim() || null,
      asOf,
    );
    if (!tariff) {
      return {
        feeType,
        productCode: query.productCode ?? null,
        asOf,
        tariff: null,
        amount: null,
        note: "No active tariff is configured for this fee type and date.",
      };
    }
    const amount = computeTariffAmount(
      {
        calculation: tariff.calculation,
        ratePercent: tariff.rate_percent == null ? null : Number(tariff.rate_percent),
        flatAmount: tariff.flat_amount == null ? null : Number(tariff.flat_amount),
        minAmount: tariff.min_amount == null ? null : Number(tariff.min_amount),
        maxAmount: tariff.max_amount == null ? null : Number(tariff.max_amount),
      },
      baseAmount,
    );
    return {
      feeType,
      productCode: query.productCode ?? null,
      asOf,
      tariff: mapTariff(tariff),
      baseAmount: roundMoney(baseAmount),
      amount,
      currency: tariff.currency,
    };
  }

  async listInvoices(user: NgelpPrincipal, query: InvoiceQueryDto = {}) {
    this.assertRole(user, READ_ROLES, "Invoice access is restricted.");
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    const conditions = ["($1::boolean OR inv.institution_id = $2)"];
    if (query.status) {
      values.push(query.status.toUpperCase());
      conditions.push(`inv.status = $${values.length}`);
    }
    if (query.institutionId) {
      values.push(query.institutionId);
      conditions.push(`inv.institution_id = $${values.length}`);
    }
    if (query.periodMonth) {
      values.push(query.periodMonth);
      conditions.push(`inv.period_month = $${values.length}`);
    }
    const page = Math.max(0, Number(query.page ?? 0) || 0);
    const size = Math.min(200, Math.max(1, Number(query.size ?? 50) || 50));
    values.push(size, page * size);
    const { rows } = await this.pool.query<InvoiceRow>(
      `${INVOICE_SELECT}
       WHERE ${conditions.join(" AND ")}
       ORDER BY inv.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return { content: rows.map(mapInvoice), totalElements: rows.length, page, size };
  }

  async getInvoice(user: NgelpPrincipal, id: string) {
    this.assertRole(user, READ_ROLES, "Invoice access is restricted.");
    const invoice = await this.loadInvoice(user, id);
    const [lines, events, settlements] = await Promise.all([
      this.pool.query(
        `SELECT il.*, g.reference AS guarantee_reference, ts.code AS tariff_code,
                ts.version_no AS tariff_version
         FROM invoice_line il
         LEFT JOIN guarantee g ON g.id = il.guarantee_id
         LEFT JOIN tariff_schedule ts ON ts.id = il.tariff_id
         WHERE il.invoice_id = $1
         ORDER BY il.created_at ASC`,
        [invoice.id],
      ),
      this.pool.query(
        `SELECT * FROM invoice_event WHERE invoice_id = $1 ORDER BY created_at ASC`,
        [invoice.id],
      ),
      this.pool.query<SettlementRow>(
        `${SETTLEMENT_SELECT} WHERE cs.invoice_id = $1 ORDER BY cs.created_at ASC`,
        [invoice.id],
      ),
    ]);
    return {
      ...mapInvoice(invoice),
      lines: lines.rows,
      events: events.rows,
      settlements: settlements.rows.map(mapSettlement),
    };
  }

  async generateInvoice(
    user: NgelpPrincipal,
    input: GenerateInvoiceDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a platform operator may generate an invoice.",
    );
    const periodMonth =
      input.periodMonth ?? new Date().toISOString().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(periodMonth)) {
      throw new BadRequestException({
        code: "INVALID_PERIOD",
        detail: "periodMonth must be YYYY-MM.",
      });
    }
    let institutionId: string | null = input.institutionId ?? null;
    if (!institutionId) {
      throw new BadRequestException({
        code: "INSTITUTION_REQUIRED",
        detail: "Select an institution to invoice.",
      });
    }
    if (!UUID_REGEX.test(institutionId)) {
      throw new BadRequestException({
        code: "INVALID_INSTITUTION_ID",
        detail: "A valid institution id is required.",
      });
    }
    const institution = await this.pool.query<{ legal_name: string }>(
      "SELECT legal_name FROM institution WHERE id = $1 LIMIT 1",
      [institutionId],
    );
    if (!institution.rows[0]) {
      throw new NotFoundException({
        code: "INSTITUTION_NOT_FOUND",
        detail: "Institution not found.",
      });
    }

    const result = await this.withTransaction(async (client) => {
      const fees = await client.query<{
        id: string;
        reference: string;
        guarantee_id: string | null;
        fee_type: string;
        amount: string;
        currency: string;
      }>(
        `SELECT id, reference, guarantee_id, fee_type, amount::text, currency
         FROM platform_fee_record
         WHERE institution_id = $1
           AND billing_status = 'PENDING'
           AND period_month = $2
         ORDER BY created_at ASC
         FOR UPDATE`,
        [institutionId, periodMonth],
      );
      if (fees.rows.length === 0) {
        throw new ConflictException({
          code: "NO_PENDING_FEES",
          detail: `No pending platform fees exist for ${periodMonth}.`,
        });
      }
      const alreadyInvoiced = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM invoice_line il
         JOIN platform_fee_record f ON f.id = il.fee_record_id
         WHERE f.institution_id = $1 AND f.period_month = $2`,
        [institutionId, periodMonth],
      );
      if (Number(alreadyInvoiced.rows[0]?.count ?? 0) > 0) {
        throw new ConflictException({
          code: "FEES_ALREADY_INVOICED",
          detail: "One or more fees for this period are already on an invoice.",
        });
      }

      const year = new Date().getFullYear();
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_invoice')::text AS seq",
      );
      const padded = seq.rows[0].seq.padStart(6, "0");
      const reference = `INV-${year}-${padded}`;
      const subtotal = roundMoney(
        fees.rows.reduce((sum, fee) => sum + Number(fee.amount), 0),
      );
      const taxAmount = 0;
      const total = roundMoney(subtotal + taxAmount);
      const currency = fees.rows[0].currency;

      const invoice = await client.query<InvoiceRow>(
        `INSERT INTO invoice
           (reference, invoice_number, institution_id, period_month, currency,
            subtotal, tax_amount, total_amount, amount_paid, status, notes,
            created_by_user_id)
         VALUES ($1,$1,$2,$3,$4,$5,$6,$7,0,'DRAFT',$8,$9)
         RETURNING *`,
        [
          reference,
          institutionId,
          periodMonth,
          currency,
          subtotal,
          taxAmount,
          total,
          input.notes?.trim() ||
            "Manual tariff-based invoice. Tax is zero because no tax schedule is configured.",
          user.sub,
        ],
      );
      for (const fee of fees.rows) {
        const tariff = await this.resolveTariff(
          fee.fee_type,
          null,
          `${periodMonth}-01`,
          client,
        );
        await client.query(
          `INSERT INTO invoice_line
             (invoice_id, fee_record_id, tariff_id, guarantee_id, fee_type,
              description, quantity, unit_amount, line_amount)
           VALUES ($1,$2,$3,$4,$5,$6,1,$7,$7)`,
          [
            invoice.rows[0].id,
            fee.id,
            tariff?.id ?? null,
            fee.guarantee_id,
            fee.fee_type,
            `${fee.fee_type} — ${fee.reference}`,
            Number(fee.amount),
          ],
        );
      }
      await client.query(
        `UPDATE platform_fee_record
         SET billing_status = 'INVOICED', updated_at = now()
         WHERE id = ANY($1::uuid[])`,
        [fees.rows.map((fee) => fee.id)],
      );
      if (input.dueDate) {
        await client.query(
          "UPDATE invoice SET due_date = $2 WHERE id = $1",
          [invoice.rows[0].id, input.dueDate],
        );
      }
      await this.appendInvoiceEvent(
        client,
        invoice.rows[0].id,
        "INVOICE_GENERATED",
        null,
        "DRAFT",
        user,
        `${fees.rows.length} fee lines, total ${total} ${currency}`,
        { feeCount: fees.rows.length },
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId,
          action: "INVOICE_GENERATED",
          entityType: "invoice",
          entityId: invoice.rows[0].id,
          detail: `${reference} for ${periodMonth}, ${total} ${currency}`,
          resultingState: "DRAFT",
          correlationId,
        },
        client,
      );
      return invoice.rows[0];
    });
    return this.getInvoice(user, result.id);
  }

  async issueInvoice(
    user: NgelpPrincipal,
    id: string,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a platform operator may issue an invoice.",
    );
    const invoice = await this.loadInvoice(user, id);
    assertInvoiceTransition(invoice.status, "ISSUED");
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE invoice
         SET status = 'ISSUED', issued_at = now(),
             issued_by_user_id = $2,
             due_date = COALESCE(due_date, CURRENT_DATE + interval '30 days'),
             updated_at = now()
         WHERE id = $1`,
        [invoice.id, user.sub],
      );
      await this.appendInvoiceEvent(
        client,
        invoice.id,
        "INVOICE_ISSUED",
        invoice.status,
        "ISSUED",
        user,
        `Invoice ${invoice.invoice_number} issued, ${invoice.total_amount} ${invoice.currency} due`,
        {},
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: invoice.institution_id,
          action: "INVOICE_ISSUED",
          entityType: "invoice",
          entityId: invoice.id,
          detail: `${invoice.invoice_number} issued`,
          previousState: invoice.status,
          resultingState: "ISSUED",
          correlationId,
        },
        client,
      );
      await this.notifications.emitForInstitution(
        invoice.institution_id,
        {
          category: "workflow",
          title: "Platform invoice issued",
          message: `Invoice ${invoice.invoice_number} for ${invoice.period_month} is due.`,
          href: `/bank/billing`,
          entityType: "invoice",
          entityId: invoice.id,
        },
        client,
      );
    });
    return this.getInvoice(user, invoice.id);
  }

  async voidInvoice(
    user: NgelpPrincipal,
    id: string,
    input: VoidInvoiceDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a platform operator may void an invoice.",
    );
    const invoice = await this.loadInvoice(user, id);
    assertInvoiceTransition(invoice.status, "VOID");
    if (Number(invoice.amount_paid) > 0) {
      throw new ConflictException({
        code: "INVOICE_HAS_PAYMENTS",
        detail: "An invoice with recorded settlements cannot be voided.",
      });
    }
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE invoice SET status = 'VOID', updated_at = now() WHERE id = $1`,
        [invoice.id],
      );
      await client.query(
        `UPDATE platform_fee_record f
         SET billing_status = 'PENDING', updated_at = now()
         FROM invoice_line il
         WHERE il.invoice_id = $1 AND il.fee_record_id = f.id`,
        [invoice.id],
      );
      await this.appendInvoiceEvent(
        client,
        invoice.id,
        "INVOICE_VOIDED",
        invoice.status,
        "VOID",
        user,
        input.reason.trim(),
        {},
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: invoice.institution_id,
          action: "INVOICE_VOIDED",
          entityType: "invoice",
          entityId: invoice.id,
          detail: input.reason.trim(),
          previousState: invoice.status,
          resultingState: "VOID",
          correlationId,
        },
        client,
      );
    });
    return this.getInvoice(user, invoice.id);
  }

  async listSettlements(user: NgelpPrincipal) {
    this.assertRole(user, READ_ROLES, "Settlement access is restricted.");
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query<SettlementRow>(
      `${SETTLEMENT_SELECT}
       WHERE ($1::boolean OR cs.institution_id = $2)
       ORDER BY cs.created_at DESC LIMIT 200`,
      [global, institutionId],
    );
    return { content: rows.map(mapSettlement), totalElements: rows.length };
  }

  async recordSettlement(
    user: NgelpPrincipal,
    invoiceId: string,
    input: RecordSettlementDto,
    correlationId?: string,
  ) {
    if (
      !PLATFORM_BILLING_ROLES.has(user.role) &&
      !INSTITUTION_BILLING_ROLES.has(user.role)
    ) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your role cannot record a settlement.",
      });
    }
    const invoice = await this.loadInvoice(user, invoiceId);
    if (invoice.institution_id !== user.institutionId && !GLOBAL_ROLES.has(user.role)) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_DENIED",
        detail: "The invoice belongs to another institution.",
      });
    }
    if (!["ISSUED", "PARTIALLY_PAID", "OVERDUE"].includes(invoice.status)) {
      throw new ConflictException({
        code: "INVOICE_NOT_PAYABLE",
        detail: `An invoice in ${invoice.status} cannot receive a settlement.`,
      });
    }
    const outstanding = roundMoney(
      Number(invoice.total_amount) - Number(invoice.amount_paid),
    );
    if (input.amount > outstanding) {
      throw new BadRequestException({
        code: "SETTLEMENT_EXCEEDS_OUTSTANDING",
        detail: `The outstanding balance is ${outstanding} ${invoice.currency}.`,
      });
    }
    const idempotencyKey =
      input.idempotencyKey?.trim() ||
      `settle:${invoice.id}:${input.paymentReference.trim()}`;
    const existing = await this.pool.query<SettlementRow>(
      `${SETTLEMENT_SELECT} WHERE cs.idempotency_key = $1 LIMIT 1`,
      [idempotencyKey],
    );
    if (existing.rows[0]) {
      return mapSettlement(existing.rows[0]);
    }

    const created = await this.withTransaction(async (client) => {
      const seq = await client.query<{ seq: string }>(
        "SELECT nextval('seq_commission_settlement')::text AS seq",
      );
      const reference = `CST-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const { rows } = await client.query<SettlementRow>(
        `INSERT INTO commission_settlement
           (reference, invoice_id, institution_id, amount, currency, settlement_mode,
            payment_reference, payment_method, status, idempotency_key,
            recorded_by_user_id, notes)
         VALUES ($1,$2,$3,$4,$5,'MANUAL_RECORD',$6,$7,'RECORDED',$8,$9,$10)
         RETURNING *`,
        [
          reference,
          invoice.id,
          invoice.institution_id,
          roundMoney(input.amount),
          invoice.currency,
          input.paymentReference.trim(),
          input.paymentMethod ?? "BANK_TRANSFER",
          idempotencyKey,
          user.sub,
          input.notes?.trim() || null,
        ],
      );
      await this.appendSettlementEvent(
        client,
        rows[0].id,
        "SETTLEMENT_RECORDED",
        null,
        "RECORDED",
        user,
        `External payment reference ${input.paymentReference.trim()} recorded; awaiting verification.`,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: invoice.institution_id,
          action: "SETTLEMENT_RECORDED",
          entityType: "commission_settlement",
          entityId: rows[0].id,
          detail: `${reference}: ${input.amount} ${invoice.currency} against ${invoice.invoice_number}`,
          resultingState: "RECORDED",
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return mapSettlement(created);
  }

  async verifySettlement(
    user: NgelpPrincipal,
    settlementId: string,
    input: VerifySettlementDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a platform operator may verify a settlement.",
    );
    const settlement = await this.loadSettlement(user, settlementId);
    assertSettlementTransition(settlement.status, "VERIFIED");
    if (settlement.recorded_by_user_id === user.sub) {
      throw new ForbiddenException({
        code: "SEPARATION_OF_DUTIES_VIOLATION",
        detail: "The officer who recorded a settlement cannot verify it.",
      });
    }
    await this.withTransaction(async (client) => {
      await client.query(
        `UPDATE commission_settlement
         SET status = 'VERIFIED', verified_by_user_id = $2, verified_at = now(),
             notes = COALESCE(notes, $3), updated_at = now()
         WHERE id = $1`,
        [settlement.id, user.sub, input.notes?.trim() || null],
      );
      await this.appendSettlementEvent(
        client,
        settlement.id,
        "SETTLEMENT_VERIFIED",
        settlement.status,
        "VERIFIED",
        user,
        input.notes?.trim() || "External payment evidence verified.",
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: settlement.institution_id,
          action: "SETTLEMENT_VERIFIED",
          entityType: "commission_settlement",
          entityId: settlement.id,
          detail: `${settlement.reference} verified`,
          previousState: settlement.status,
          resultingState: "VERIFIED",
          correlationId,
        },
        client,
      );
    });
    return this.getSettlement(user, settlement.id);
  }

  async settleSettlement(
    user: NgelpPrincipal,
    settlementId: string,
    input: SettleSettlementDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a platform operator may settle a settlement.",
    );
    const settlement = await this.loadSettlement(user, settlementId);
    assertSettlementTransition(settlement.status, "SETTLED");
    await this.withTransaction(async (client) => {
      const invoice = await client.query<InvoiceRow>(
        "SELECT * FROM invoice WHERE id = $1 FOR UPDATE",
        [settlement.invoice_id],
      );
      const current = invoice.rows[0];
      const paid = roundMoney(Number(current.amount_paid) + Number(settlement.amount));
      if (paid > Number(current.total_amount) + 0.001) {
        throw new ConflictException({
          code: "INVOICE_OVERPAID",
          detail: "The settlement would overpay the invoice.",
        });
      }
      const status = deriveInvoiceStatus(Number(current.total_amount), paid);
      await client.query(
        `UPDATE invoice
         SET amount_paid = $2, status = $3,
             paid_at = CASE WHEN $3 = 'PAID' THEN now() ELSE paid_at END,
             updated_at = now()
         WHERE id = $1`,
        [current.id, paid, status],
      );
      if (status === "PAID") {
        await client.query(
          `UPDATE platform_fee_record f
           SET billing_status = 'SETTLED', updated_at = now()
           FROM invoice_line il
           WHERE il.invoice_id = $1 AND il.fee_record_id = f.id`,
          [current.id],
        );
      }
      await client.query(
        `UPDATE commission_settlement
         SET status = 'SETTLED', settled_at = now(),
             bank_confirmation_ref = COALESCE($2, bank_confirmation_ref),
             notes = COALESCE(notes, $3), updated_at = now()
         WHERE id = $1`,
        [settlement.id, input.bankConfirmationRef?.trim() || null, input.notes?.trim() || null],
      );
      await client.query(
        `INSERT INTO invoice_event
           (invoice_id, event_type, from_status, to_status, actor_user_id,
            actor_name, actor_role, detail, metadata)
         VALUES ($1,'SETTLEMENT_APPLIED',$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [
          current.id,
          current.status,
          status,
          user.sub,
          user.email || user.sub,
          user.role,
          `Settlement ${settlement.reference} applied: ${settlement.amount} ${current.currency}`,
          JSON.stringify({ settlementId: settlement.id }),
        ],
      );
      await this.appendSettlementEvent(
        client,
        settlement.id,
        "SETTLEMENT_SETTLED",
        settlement.status,
        "SETTLED",
        user,
        `Applied to invoice ${current.invoice_number}; invoice is ${status}.`,
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: settlement.institution_id,
          action: "SETTLEMENT_SETTLED",
          entityType: "commission_settlement",
          entityId: settlement.id,
          detail: `${settlement.reference} applied to ${current.invoice_number}`,
          previousState: settlement.status,
          resultingState: "SETTLED",
          correlationId,
        },
        client,
      );
      await this.notifications.emitForInstitution(
        settlement.institution_id,
        {
          category: "workflow",
          title: "Settlement applied",
          message: `Payment ${settlement.payment_reference} was applied to invoice ${current.invoice_number}. Invoice status: ${status}.`,
          href: "/bank/billing",
          entityType: "invoice",
          entityId: current.id,
        },
        client,
      );
    });
    return this.getSettlement(user, settlement.id);
  }

  async reverseSettlement(
    user: NgelpPrincipal,
    settlementId: string,
    input: ReverseSettlementDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a platform operator may reverse a settlement.",
    );
    const settlement = await this.loadSettlement(user, settlementId);
    assertSettlementTransition(settlement.status, "REVERSED");
    await this.withTransaction(async (client) => {
      if (settlement.status === "SETTLED") {
        const invoice = await client.query<InvoiceRow>(
          "SELECT * FROM invoice WHERE id = $1 FOR UPDATE",
          [settlement.invoice_id],
        );
        const current = invoice.rows[0];
        const paid = Math.max(
          0,
          roundMoney(Number(current.amount_paid) - Number(settlement.amount)),
        );
        const status =
          paid === 0
            ? "ISSUED"
            : deriveInvoiceStatus(Number(current.total_amount), paid);
        await client.query(
          `UPDATE invoice
           SET amount_paid = $2, status = $3, paid_at = NULL, updated_at = now()
           WHERE id = $1`,
          [current.id, paid, status],
        );
        await client.query(
          `UPDATE platform_fee_record f
           SET billing_status = 'INVOICED', updated_at = now()
           FROM invoice_line il
           WHERE il.invoice_id = $1 AND il.fee_record_id = f.id`,
          [current.id],
        );
      }
      await client.query(
        `UPDATE commission_settlement
         SET status = 'REVERSED', reversal_reason = $2, updated_at = now()
         WHERE id = $1`,
        [settlement.id, input.reason.trim()],
      );
      await this.appendSettlementEvent(
        client,
        settlement.id,
        "SETTLEMENT_REVERSED",
        settlement.status,
        "REVERSED",
        user,
        input.reason.trim(),
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: settlement.institution_id,
          action: "SETTLEMENT_REVERSED",
          entityType: "commission_settlement",
          entityId: settlement.id,
          detail: input.reason.trim(),
          previousState: settlement.status,
          resultingState: "REVERSED",
          correlationId,
        },
        client,
      );
    });
    return this.getSettlement(user, settlement.id);
  }

  async listFeeTransactions(
    user: NgelpPrincipal,
    query: FinancialTransactionQueryDto = {},
  ) {
    this.assertRole(user, READ_ROLES, "Financial transaction access is restricted.");
    const { global, institutionId } = this.scope(user);
    const values: unknown[] = [global, institutionId];
    const conditions: string[] = ["($1::boolean OR f.institution_id = $2)"];

    if (query.category?.trim()) {
      values.push(query.category.trim().toUpperCase());
      conditions.push(`coalesce(f.fee_category, f.fee_type) = $${values.length}`);
    }
    if (query.status?.trim()) {
      values.push(query.status.trim().toUpperCase());
      conditions.push(`f.billing_status = $${values.length}`);
    }
    if (query.institutionId?.trim() && global) {
      values.push(query.institutionId.trim());
      conditions.push(`f.institution_id::text = $${values.length}`);
    }
    if (query.from) {
      values.push(query.from);
      conditions.push(`f.created_at >= $${values.length}::date`);
    }
    if (query.to) {
      values.push(query.to);
      conditions.push(`f.created_at < ($${values.length}::date + interval '1 day')`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(f.reference) LIKE $${values.length}
          OR lower(i.legal_name) LIKE $${values.length}
          OR lower(coalesce(g.reference, '')) LIKE $${values.length}
          OR lower(coalesce(f.payment_reference, '')) LIKE $${values.length})`,
      );
    }

    const where = conditions.join(" AND ");
    const page = Math.max(0, Number(query.page ?? 0) || 0);
    const size = Math.min(200, Math.max(1, Number(query.size ?? 50) || 50));

    const countRes = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM platform_fee_record f
       JOIN institution i ON i.id = f.institution_id
       LEFT JOIN guarantee g ON g.id = f.guarantee_id
       WHERE ${where}`,
      values,
    );

    const { rows } = await this.pool.query(
      `SELECT f.*, i.legal_name AS institution_name, i.code AS institution_code,
              g.reference AS guarantee_reference, gp.code AS product_code, gp.name AS product_name
       FROM platform_fee_record f
       JOIN institution i ON i.id = f.institution_id
       LEFT JOIN guarantee g ON g.id = f.guarantee_id
       LEFT JOIN guarantee_product gp ON gp.id = g.product_id
       WHERE ${where}
       ORDER BY f.created_at DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, size, page * size],
    );

    return {
      content: rows.map((r) => ({
        id: r.id,
        reference: r.reference,
        institutionId: r.institution_id,
        institutionName: r.institution_name,
        institutionCode: r.institution_code,
        guaranteeId: r.guarantee_id,
        guaranteeReference: r.guarantee_reference ?? null,
        productCode: r.product_code ?? null,
        productName: r.product_name ?? null,
        feeType: r.fee_type,
        feeCategory: r.fee_category ?? r.fee_type,
        amount: Number(r.amount),
        taxAmount: Number(r.tax_amount ?? 0),
        currency: r.currency,
        status: r.billing_status,
        periodMonth: r.period_month,
        tariffId: r.tariff_id ?? null,
        tariffCode: r.tariff_code ?? null,
        tariffVersion: r.tariff_version ?? null,
        feeSource: r.fee_source ?? "LEGACY_RATE",
        paymentChannel: r.payment_channel ?? null,
        paymentReference: r.payment_reference ?? null,
        reconciliationStatus: r.reconciliation_status ?? "PENDING",
        confirmedAt: r.confirmed_at ?? null,
        calculationNote: r.calculation_note ?? null,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      totalElements: countRes.rows[0]?.count ?? rows.length,
      page,
      size,
    };
  }

  async createFeeTransaction(
    user: NgelpPrincipal,
    input: CreateFeeTransactionDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a System Finance Manager or Platform Operator may record platform fee assessments.",
    );
    if (!UUID_REGEX.test(input.institutionId)) {
      throw new BadRequestException({
        code: "INVALID_INSTITUTION_ID",
        detail: "A valid institution id is required.",
      });
    }
    const instCheck = await this.pool.query<{ id: string; legal_name: string }>(
      "SELECT id, legal_name FROM institution WHERE id = $1 LIMIT 1",
      [input.institutionId],
    );
    if (!instCheck.rows[0]) {
      throw new NotFoundException({
        code: "INSTITUTION_NOT_FOUND",
        detail: "Institution not found.",
      });
    }
    const amount = roundMoney(input.amount);
    const taxAmount = roundMoney(input.taxAmount ?? 0);
    const periodMonth = new Date().toISOString().slice(0, 7);
    const tariff = await this.resolveTariff(
      input.feeType,
      null,
      new Date().toISOString().slice(0, 10),
    );
    const created = await this.withTransaction(async (client) => {
      const ref = `FEE-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;
      const { rows } = await client.query(
        `INSERT INTO platform_fee_record
           (reference, institution_id, guarantee_id, fee_type, fee_category,
            amount, tax_amount, currency, billing_status, period_month,
            tariff_id, tariff_code, tariff_version, fee_source, calculation_note,
            payment_channel, payment_reference, reconciliation_status)
         VALUES ($1,$2,$3,$4,$4,$5,$6,$7,'PENDING',$8,$9,$10,$11,$12,$13,$14,$15,'PENDING')
         RETURNING *`,
        [
          ref,
          input.institutionId,
          input.guaranteeId ?? null,
          input.feeType,
          amount,
          taxAmount,
          (input.currency ?? "ETB").toUpperCase(),
          periodMonth,
          tariff?.id ?? null,
          tariff?.code ?? null,
          tariff?.version_no ?? null,
          tariff ? "TARIFF_SCHEDULE" : "MANUAL_ASSESSMENT",
          input.note?.trim() || `${input.feeType} assessment`,
          input.paymentChannel?.trim() || null,
          input.paymentReference?.trim() || null,
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: input.institutionId,
          action: "PLATFORM_FEE_RECORDED",
          entityType: "platform_fee_record",
          entityId: rows[0].id,
          detail: `${ref}: ${input.feeType} ${amount} ${(input.currency ?? "ETB").toUpperCase()}`,
          resultingState: "PENDING",
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return created;
  }

  async listRefunds(user: NgelpPrincipal) {
    this.assertRole(user, READ_ROLES, "Refund access is restricted.");
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query(
      `SELECT br.*, i.legal_name AS institution_name,
              f.reference AS fee_reference, inv.invoice_number, cs.reference AS settlement_reference,
              ru.full_name AS requested_by_name, au.full_name AS approved_by_name
       FROM billing_refund br
       JOIN institution i ON i.id = br.institution_id
       LEFT JOIN platform_fee_record f ON f.id = br.fee_record_id
       LEFT JOIN invoice inv ON inv.id = br.invoice_id
       LEFT JOIN commission_settlement cs ON cs.id = br.settlement_id
       LEFT JOIN platform_user ru ON ru.id = br.requested_by_user_id
       LEFT JOIN platform_user au ON au.id = br.approved_by_user_id
       WHERE $1::boolean OR br.institution_id = $2
       ORDER BY br.created_at DESC LIMIT 200`,
      [global, institutionId],
    );
    return {
      content: rows.map((r) => ({
        id: r.id,
        reference: r.reference,
        institutionId: r.institution_id,
        institutionName: r.institution_name,
        feeRecordId: r.fee_record_id,
        feeReference: r.fee_reference ?? null,
        invoiceId: r.invoice_id,
        invoiceNumber: r.invoice_number ?? null,
        settlementId: r.settlement_id,
        settlementReference: r.settlement_reference ?? null,
        refundType: r.refund_type,
        amount: Number(r.amount),
        currency: r.currency,
        reason: r.reason,
        evidenceRef: r.evidence_ref,
        status: r.status,
        idempotencyKey: r.idempotency_key,
        requestedByUserId: r.requested_by_user_id,
        requestedByName: r.requested_by_name ?? null,
        approvedByUserId: r.approved_by_user_id,
        approvedByName: r.approved_by_name ?? null,
        decisionNote: r.decision_note,
        decidedAt: r.decided_at,
        processedAt: r.processed_at,
        createdAt: r.created_at,
      })),
      totalElements: rows.length,
    };
  }

  async createRefund(
    user: NgelpPrincipal,
    input: CreateRefundDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a System Finance Manager or Platform Operator may initiate a fee refund.",
    );
    if (!input.feeRecordId && !input.invoiceId && !input.settlementId) {
      throw new BadRequestException({
        code: "REFUND_SOURCE_REQUIRED",
        detail: "Provide a feeRecordId, invoiceId, or settlementId to refund.",
      });
    }
    const idempotencyKey = input.idempotencyKey.trim();
    const existing = await this.pool.query(
      "SELECT * FROM billing_refund WHERE idempotency_key = $1 LIMIT 1",
      [idempotencyKey],
    );
    if (existing.rows[0]) {
      return existing.rows[0];
    }

    const created = await this.withTransaction(async (client) => {
      let institutionId: string;
      let currency = "ETB";
      let maxRefundable = 0;

      if (input.feeRecordId) {
        const feeRes = await client.query<{
          id: string;
          institution_id: string;
          amount: string;
          currency: string;
          billing_status: string;
        }>("SELECT id, institution_id, amount, currency, billing_status FROM platform_fee_record WHERE id = $1 FOR UPDATE", [
          input.feeRecordId,
        ]);
        const fee = feeRes.rows[0];
        if (!fee) {
          throw new NotFoundException({ code: "FEE_NOT_FOUND", detail: "Original fee record not found." });
        }
        const already = await client.query<{ total: string }>(
          `SELECT coalesce(sum(amount), 0)::text AS total FROM billing_refund
           WHERE fee_record_id = $1 AND status IN ('PENDING_APPROVAL','APPROVED','PROCESSED')`,
          [fee.id],
        );
        institutionId = fee.institution_id;
        currency = fee.currency;
        maxRefundable = roundMoney(Number(fee.amount) - Number(already.rows[0]?.total ?? 0));
      } else if (input.settlementId) {
        const settleRes = await client.query<{
          id: string;
          institution_id: string;
          amount: string;
          currency: string;
          status: string;
        }>("SELECT id, institution_id, amount, currency, status FROM commission_settlement WHERE id = $1 FOR UPDATE", [
          input.settlementId,
        ]);
        const settle = settleRes.rows[0];
        if (!settle) {
          throw new NotFoundException({ code: "SETTLEMENT_NOT_FOUND", detail: "Original settlement not found." });
        }
        const already = await client.query<{ total: string }>(
          `SELECT coalesce(sum(amount), 0)::text AS total FROM billing_refund
           WHERE settlement_id = $1 AND status IN ('PENDING_APPROVAL','APPROVED','PROCESSED')`,
          [settle.id],
        );
        institutionId = settle.institution_id;
        currency = settle.currency;
        maxRefundable = roundMoney(Number(settle.amount) - Number(already.rows[0]?.total ?? 0));
      } else {
        const invRes = await client.query<{
          id: string;
          institution_id: string;
          amount_paid: string;
          currency: string;
        }>("SELECT id, institution_id, amount_paid, currency FROM invoice WHERE id = $1 FOR UPDATE", [
          input.invoiceId,
        ]);
        const inv = invRes.rows[0];
        if (!inv) {
          throw new NotFoundException({ code: "INVOICE_NOT_FOUND", detail: "Original invoice not found." });
        }
        const already = await client.query<{ total: string }>(
          `SELECT coalesce(sum(amount), 0)::text AS total FROM billing_refund
           WHERE invoice_id = $1 AND status IN ('PENDING_APPROVAL','APPROVED','PROCESSED')`,
          [inv.id],
        );
        institutionId = inv.institution_id;
        currency = inv.currency;
        maxRefundable = roundMoney(Number(inv.amount_paid) - Number(already.rows[0]?.total ?? 0));
      }

      if (input.amount > maxRefundable + 0.001) {
        throw new ConflictException({
          code: "DUPLICATE_REFUND_OR_EXCEEDS_SOURCE",
          detail: `Refund exceeds remaining refundable balance (${maxRefundable} ${currency}). Duplicate refunds are rejected.`,
        });
      }

      const seq = await client.query<{ seq: string }>("SELECT nextval('seq_billing_refund')::text AS seq");
      const reference = `RFD-${new Date().getFullYear()}-${seq.rows[0].seq.padStart(6, "0")}`;
      const { rows } = await client.query(
        `INSERT INTO billing_refund
           (reference, institution_id, fee_record_id, invoice_id, settlement_id,
            refund_type, amount, currency, reason, evidence_ref, status,
            idempotency_key, requested_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'PENDING_APPROVAL',$11,$12)
         RETURNING *`,
        [
          reference,
          institutionId,
          input.feeRecordId ?? null,
          input.invoiceId ?? null,
          input.settlementId ?? null,
          input.refundType,
          roundMoney(input.amount),
          currency,
          input.reason.trim(),
          input.evidenceRef?.trim() || null,
          idempotencyKey,
          user.sub,
        ],
      );
      await client.query(
        `INSERT INTO billing_refund_event
           (refund_id, event_type, from_status, to_status, actor_user_id, actor_name, actor_role, detail)
         VALUES ($1,'REFUND_REQUESTED',NULL,'PENDING_APPROVAL',$2,$3,$4,$5)`,
        [rows[0].id, user.sub, user.email || user.sub, user.role, input.reason.trim()],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId,
          action: "BILLING_REFUND_REQUESTED",
          entityType: "billing_refund",
          entityId: rows[0].id,
          detail: `${reference} ${input.refundType} ${input.amount} ${currency}: ${input.reason.trim()}`,
          resultingState: "PENDING_APPROVAL",
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return created;
  }

  async decideRefund(
    user: NgelpPrincipal,
    refundId: string,
    input: RefundDecisionDto,
    correlationId?: string,
  ) {
    this.assertRole(
      user,
      PLATFORM_BILLING_ROLES,
      "Only a System Finance Manager or Platform Operator may decide refunds.",
    );
    if (!UUID_REGEX.test(refundId)) {
      throw new BadRequestException({ code: "INVALID_REFUND_ID", detail: "A valid refund id is required." });
    }
    const existingRes = await this.pool.query(
      "SELECT * FROM billing_refund WHERE id = $1 LIMIT 1",
      [refundId],
    );
    const refund = existingRes.rows[0];
    if (!refund) {
      throw new NotFoundException({ code: "REFUND_NOT_FOUND", detail: "Refund request not found." });
    }
    if (refund.requested_by_user_id === user.sub) {
      throw new ForbiddenException({
        code: "SEPARATION_OF_DUTIES_VIOLATION",
        detail: "The officer who initiated a refund cannot approve or reject it.",
      });
    }
    const nextStatus = input.decision === "APPROVE" ? "PROCESSED" : "REJECTED";
    assertRefundTransition(refund.status, nextStatus);

    const updated = await this.withTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE billing_refund
         SET status = $2,
             approved_by_user_id = $3,
             decision_note = $4,
             decided_at = now(),
             processed_at = CASE WHEN $2 = 'PROCESSED' THEN now() ELSE processed_at END,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [refund.id, nextStatus, user.sub, input.note.trim()],
      );
      await client.query(
        `INSERT INTO billing_refund_event
           (refund_id, event_type, from_status, to_status, actor_user_id, actor_name, actor_role, detail)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          refund.id,
          nextStatus === "PROCESSED" ? "REFUND_PROCESSED" : "REFUND_REJECTED",
          refund.status,
          nextStatus,
          user.sub,
          user.email || user.sub,
          user.role,
          input.note.trim(),
        ],
      );
      await this.audit.record(
        {
          actorEmail: user.email,
          actorUserId: user.sub,
          institutionId: refund.institution_id,
          action: nextStatus === "PROCESSED" ? "BILLING_REFUND_PROCESSED" : "BILLING_REFUND_REJECTED",
          entityType: "billing_refund",
          entityId: refund.id,
          detail: `${refund.reference}: ${input.note.trim()}`,
          previousState: refund.status,
          resultingState: nextStatus,
          correlationId,
        },
        client,
      );
      return rows[0];
    });
    return updated;
  }

  async reconciliationSummary(user: NgelpPrincipal) {
    this.assertRole(user, READ_ROLES, "Financial reconciliation access is restricted.");
    const { global, institutionId } = this.scope(user);
    const [byInstitution, discrepancies] = await Promise.all([
      this.pool.query(
        `SELECT i.id AS institution_id, i.legal_name AS institution_name, i.code AS institution_code,
                coalesce(sum(inv.total_amount) FILTER (WHERE inv.status <> 'VOID'), 0)::numeric AS expected_total,
                coalesce(sum(inv.amount_paid) FILTER (WHERE inv.status <> 'VOID'), 0)::numeric AS received_total,
                coalesce(sum(inv.total_amount - inv.amount_paid) FILTER (WHERE inv.status NOT IN ('VOID','PAID')), 0)::numeric AS outstanding_total,
                count(inv.id) FILTER (WHERE inv.status = 'OVERDUE')::int AS overdue_invoices
         FROM institution i
         LEFT JOIN invoice inv ON inv.institution_id = i.id
         WHERE $1::boolean OR i.id = $2
         GROUP BY i.id, i.legal_name, i.code
         HAVING count(inv.id) > 0
         ORDER BY outstanding_total DESC, i.legal_name ASC`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT r.*, i.legal_name AS institution_name, g.reference AS guarantee_reference
         FROM reconciliation_record r
         JOIN institution i ON i.id = r.institution_id
         LEFT JOIN guarantee g ON g.id = r.guarantee_id
         WHERE ($1::boolean OR r.institution_id = $2)
           AND r.resolution_status <> 'MATCHED'
         ORDER BY r.created_at DESC LIMIT 100`,
        [global, institutionId],
      ),
    ]);
    return {
      byInstitution: byInstitution.rows.map((r) => ({
        institutionId: r.institution_id,
        institutionName: r.institution_name,
        institutionCode: r.institution_code,
        expectedTotal: Number(r.expected_total),
        receivedTotal: Number(r.received_total),
        outstandingTotal: Number(r.outstanding_total),
        overdueInvoices: r.overdue_invoices,
      })),
      discrepancies: discrepancies.rows,
      asOf: new Date().toISOString(),
    };
  }

  async generateFinancialReport(
    user: NgelpPrincipal,
    query: FinancialReportQueryDto = {},
  ) {
    this.assertRole(user, READ_ROLES, "Financial reports access is restricted.");
    const { global, institutionId } = this.scope(user);
    const reportType = (query.reportType || "MONTHLY").toUpperCase();
    const values: unknown[] = [global, institutionId];
    const dateConds: string[] = [];
    if (query.from) {
      values.push(query.from);
      dateConds.push(`f.created_at >= $${values.length}::date`);
    }
    if (query.to) {
      values.push(query.to);
      dateConds.push(`f.created_at < ($${values.length}::date + interval '1 day')`);
    }
    if (query.institutionId?.trim() && global) {
      values.push(query.institutionId.trim());
      dateConds.push(`f.institution_id::text = $${values.length}`);
    }
    const extraWhere = dateConds.length ? `AND ${dateConds.join(" AND ")}` : "";

    let rows: Array<Record<string, unknown>> = [];
    if (reportType === "BY_INSTITUTION") {
      const res = await this.pool.query(
        `SELECT i.code AS institution_code, i.legal_name AS institution_name,
                count(f.id)::int AS fee_count,
                coalesce(sum(f.amount), 0)::numeric AS gross_fees,
                coalesce(sum(f.tax_amount), 0)::numeric AS tax_total,
                coalesce(sum(f.amount) FILTER (WHERE f.billing_status = 'SETTLED'), 0)::numeric AS settled_revenue
         FROM platform_fee_record f
         JOIN institution i ON i.id = f.institution_id
         WHERE ($1::boolean OR f.institution_id = $2) ${extraWhere}
         GROUP BY i.code, i.legal_name ORDER BY gross_fees DESC`,
        values,
      );
      rows = res.rows;
    } else if (reportType === "BY_PRODUCT") {
      const res = await this.pool.query(
        `SELECT coalesce(gp.code, 'UNSPECIFIED') AS product_code,
                coalesce(gp.name, 'General Platform Fee') AS product_name,
                count(f.id)::int AS fee_count,
                coalesce(sum(f.amount), 0)::numeric AS total_amount
         FROM platform_fee_record f
         LEFT JOIN guarantee g ON g.id = f.guarantee_id
         LEFT JOIN guarantee_product gp ON gp.id = g.product_id
         WHERE ($1::boolean OR f.institution_id = $2) ${extraWhere}
         GROUP BY gp.code, gp.name ORDER BY total_amount DESC`,
        values,
      );
      rows = res.rows;
    } else if (reportType === "REFUNDS") {
      const res = await this.pool.query(
        `SELECT br.reference, br.refund_type, i.legal_name AS institution_name,
                br.amount, br.currency, br.status, br.reason, br.created_at
         FROM billing_refund br
         JOIN institution i ON i.id = br.institution_id
         WHERE ($1::boolean OR br.institution_id = $2)
         ORDER BY br.created_at DESC LIMIT 500`,
        [global, institutionId],
      );
      rows = res.rows;
    } else if (reportType === "SETTLEMENTS" || reportType === "OUTSTANDING_RECEIVABLES") {
      const recon = await this.reconciliationSummary(user);
      rows = recon.byInstitution;
    } else if (reportType === "RECONCILIATION_DISCREPANCIES") {
      const recon = await this.reconciliationSummary(user);
      rows = recon.discrepancies;
    } else {
      const bucket = reportType === "DAILY" ? "YYYY-MM-DD" : "YYYY-MM";
      const res = await this.pool.query(
        `SELECT to_char(f.created_at, '${bucket}') AS period,
                coalesce(f.fee_category, f.fee_type) AS fee_category,
                count(f.id)::int AS transactions,
                coalesce(sum(f.amount), 0)::numeric AS gross_amount,
                coalesce(sum(f.tax_amount), 0)::numeric AS tax_amount,
                coalesce(sum(f.amount) FILTER (WHERE f.billing_status = 'SETTLED'), 0)::numeric AS settled_amount
         FROM platform_fee_record f
         WHERE ($1::boolean OR f.institution_id = $2) ${extraWhere}
         GROUP BY period, coalesce(f.fee_category, f.fee_type)
         ORDER BY period DESC, fee_category ASC`,
        values,
      );
      rows = res.rows;
    }

    const headers = rows.length ? Object.keys(rows[0]) : ["message"];
    const csvLines = rows.length
      ? [
          headers.join(","),
          ...rows.map((row) =>
            headers
              .map((h) => `"${String(row[h] ?? "").replace(/"/g, '""')}"`)
              .join(","),
          ),
        ]
      : ["message", '"No records found for the selected report filters"'];

    return {
      reportType,
      generatedAt: new Date().toISOString(),
      totalRows: rows.length,
      rows,
      csv: csvLines.join("\n"),
    };
  }

  async dashboard(user: NgelpPrincipal) {
    this.assertRole(user, READ_ROLES, "Billing dashboard access is restricted.");
    const { global, institutionId } = this.scope(user);
    const [invoices, settlements, fees, feeCategories, refunds, discrepancies, trend] = await Promise.all([
      this.pool.query(
        `SELECT status, count(*)::int AS count,
                coalesce(sum(total_amount), 0)::numeric AS total,
                coalesce(sum(amount_paid), 0)::numeric AS paid
         FROM invoice WHERE $1::boolean OR institution_id = $2
         GROUP BY status`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT status, count(*)::int AS count,
                coalesce(sum(amount), 0)::numeric AS total
         FROM commission_settlement WHERE $1::boolean OR institution_id = $2
         GROUP BY status`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT billing_status, count(*)::int AS count,
                coalesce(sum(amount), 0)::numeric AS total,
                coalesce(sum(tax_amount), 0)::numeric AS tax_total
         FROM platform_fee_record WHERE $1::boolean OR institution_id = $2
         GROUP BY billing_status`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT coalesce(fee_category, fee_type) AS category,
                count(*)::int AS count,
                coalesce(sum(amount), 0)::numeric AS total
         FROM platform_fee_record WHERE $1::boolean OR institution_id = $2
         GROUP BY coalesce(fee_category, fee_type)`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT status, count(*)::int AS count,
                coalesce(sum(amount), 0)::numeric AS total
         FROM billing_refund WHERE $1::boolean OR institution_id = $2
         GROUP BY status`,
        [global, institutionId],
      ),
      this.pool.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM reconciliation_record
         WHERE ($1::boolean OR institution_id = $2) AND resolution_status <> 'MATCHED'`,
        [global, institutionId],
      ),
      this.pool.query(
        `SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month,
                coalesce(sum(total_amount), 0)::numeric AS total
         FROM invoice
         WHERE ($1::boolean OR institution_id = $2)
           AND created_at >= now() - interval '12 months'
         GROUP BY month ORDER BY month`,
        [global, institutionId],
      ),
    ]);

    const catSum = (codes: string[]) =>
      feeCategories.rows
        .filter((r) => codes.includes(r.category))
        .reduce((sum, r) => sum + Number(r.total), 0);
    const grossCollections = fees.rows
      .filter((r) => r.billing_status !== "WAIVED")
      .reduce((sum, r) => sum + Number(r.total), 0);
    const settledRevenue = fees.rows
      .filter((r) => r.billing_status === "SETTLED")
      .reduce((sum, r) => sum + Number(r.total), 0);
    const processedRefunds = refunds.rows
      .filter((r) => r.status === "PROCESSED")
      .reduce((sum, r) => sum + Number(r.total), 0);
    const settlementsReceivedTotal = settlements.rows
      .filter((r) => r.status === "SETTLED")
      .reduce((sum, r) => sum + Number(r.total), 0);
    const outstandingSettlementBalance = invoices.rows
      .filter((r) => !["VOID", "PAID"].includes(r.status))
      .reduce((sum, r) => sum + Math.max(0, Number(r.total) - Number(r.paid)), 0);
    const pendingTransactionsCount =
      fees.rows.filter((r) => r.billing_status === "PENDING").reduce((s, r) => s + Number(r.count), 0) +
      settlements.rows.filter((r) => ["RECORDED", "VERIFIED"].includes(r.status)).reduce((s, r) => s + Number(r.count), 0);
    const failedTransactionsCount = settlements.rows
      .filter((r) => ["REJECTED", "REVERSED"].includes(r.status))
      .reduce((s, r) => s + Number(r.count), 0);

    return {
      invoicesByStatus: Object.fromEntries(
        invoices.rows.map((r) => [
          r.status,
          { count: r.count, total: Number(r.total), paid: Number(r.paid) },
        ]),
      ),
      settlementsByStatus: Object.fromEntries(
        settlements.rows.map((r) => [
          r.status,
          { count: r.count, total: Number(r.total) },
        ]),
      ),
      feesByBillingStatus: Object.fromEntries(
        fees.rows.map((r) => [
          r.billing_status,
          { count: r.count, total: Number(r.total) },
        ]),
      ),
      feesByCategory: Object.fromEntries(
        feeCategories.rows.map((r) => [
          r.category,
          { count: r.count, total: Number(r.total) },
        ]),
      ),
      invoicedByMonth: trend.rows.map((r) => ({
        month: r.month,
        total: Number(r.total),
      })),
      kpis: {
        grossCollections: roundMoney(grossCollections),
        netPlatformRevenue: roundMoney(Math.max(0, settledRevenue - processedRefunds)),
        totalPlatformRevenue: roundMoney(Math.max(0, grossCollections - processedRefunds)),
        registrationFeesTotal: roundMoney(catSum(["INSTITUTION_REGISTRATION_FEE", "APPLICANT_REGISTRATION_FEE", "SUBSCRIPTION"])),
        serviceFeesTotal: roundMoney(catSum(["PLATFORM_SERVICE_FEE", "VERIFICATION_FEE"])),
        processingFeesTotal: roundMoney(catSum(["GUARANTEE_PROCESSING_FEE", "ISSUANCE_EXCHANGE_FEE", "PLATFORM_COMMISSION"])),
        taxTotal: roundMoney(fees.rows.reduce((s, r) => s + Number(r.tax_total ?? 0), 0)),
        totalRefunds: roundMoney(processedRefunds),
        settlementsReceivedTotal: roundMoney(settlementsReceivedTotal),
        outstandingSettlementBalance: roundMoney(outstandingSettlementBalance),
        pendingTransactionsCount,
        failedTransactionsCount,
        reconciliationDiscrepanciesCount: discrepancies.rows[0]?.count ?? 0,
      },
      revenueBoundaryNote:
        "Guarantee principal face values and bank cash-margin collateral are strictly excluded from NGELP platform revenue.",
      settlementMode: "MANUAL_RECORD",
      note: "Settlements are manually recorded external payment references verified by a second operator. No payment processor is connected.",
      asOf: new Date().toISOString(),
    };
  }

  private async loadInvoice(user: NgelpPrincipal, id: string): Promise<InvoiceRow> {
    if (!UUID_REGEX.test(id) && !id.startsWith("INV-")) {
      throw new BadRequestException({
        code: "INVALID_INVOICE_ID",
        detail: "A valid invoice id or reference is required.",
      });
    }
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query<InvoiceRow>(
      `${INVOICE_SELECT}
       WHERE (inv.id::text = $3 OR upper(inv.invoice_number) = upper($3))
         AND ($1::boolean OR inv.institution_id = $2)
       LIMIT 1`,
      [global, institutionId, id],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "INVOICE_NOT_FOUND",
        detail: "Invoice not found in your scope.",
      });
    }
    return rows[0];
  }

  private async loadSettlement(
    user: NgelpPrincipal,
    id: string,
  ): Promise<SettlementRow> {
    if (!UUID_REGEX.test(id) && !id.startsWith("CST-")) {
      throw new BadRequestException({
        code: "INVALID_SETTLEMENT_ID",
        detail: "A valid settlement id or reference is required.",
      });
    }
    const { global, institutionId } = this.scope(user);
    const { rows } = await this.pool.query<SettlementRow>(
      `${SETTLEMENT_SELECT}
       WHERE (cs.id::text = $3 OR upper(cs.reference) = upper($3))
         AND ($1::boolean OR cs.institution_id = $2)
       LIMIT 1`,
      [global, institutionId, id],
    );
    if (!rows[0]) {
      throw new NotFoundException({
        code: "SETTLEMENT_NOT_FOUND",
        detail: "Settlement not found in your scope.",
      });
    }
    return rows[0];
  }

  private async getSettlement(user: NgelpPrincipal, id: string) {
    const settlement = await this.loadSettlement(user, id);
    const events = await this.pool.query(
      `SELECT * FROM commission_settlement_event
       WHERE settlement_id = $1 ORDER BY created_at ASC`,
      [settlement.id],
    );
    return { ...mapSettlement(settlement), events: events.rows };
  }

  private async appendInvoiceEvent(
    client: PoolClient,
    invoiceId: string,
    eventType: string,
    fromStatus: string | null,
    toStatus: string,
    user: NgelpPrincipal,
    detail: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await client.query(
      `INSERT INTO invoice_event
         (invoice_id, event_type, from_status, to_status, actor_user_id,
          actor_name, actor_role, detail, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
      [
        invoiceId,
        eventType,
        fromStatus,
        toStatus,
        user.sub,
        user.email || user.sub,
        user.role,
        detail.slice(0, 2000),
        JSON.stringify(metadata),
      ],
    );
  }

  private async appendSettlementEvent(
    client: PoolClient,
    settlementId: string,
    eventType: string,
    fromStatus: string | null,
    toStatus: string,
    user: NgelpPrincipal,
    detail: string,
  ): Promise<void> {
    await client.query(
      `INSERT INTO commission_settlement_event
         (settlement_id, event_type, from_status, to_status, actor_user_id,
          actor_name, actor_role, detail)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        settlementId,
        eventType,
        fromStatus,
        toStatus,
        user.sub,
        user.email || user.sub,
        user.role,
        detail.slice(0, 2000),
      ],
    );
  }
}
