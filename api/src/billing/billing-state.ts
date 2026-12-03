import { BadRequestException, ConflictException } from "@nestjs/common";

export interface TariffCalculation {
  calculation: string;
  ratePercent?: number | null;
  flatAmount?: number | null;
  minAmount?: number | null;
  maxAmount?: number | null;
}

export const INVOICE_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["ISSUED", "VOID"],
  ISSUED: ["PARTIALLY_PAID", "PAID", "OVERDUE", "VOID"],
  PARTIALLY_PAID: ["PAID", "OVERDUE", "VOID"],
  OVERDUE: ["PARTIALLY_PAID", "PAID", "VOID"],
  PAID: ["VOID"],
  VOID: [],
};

export const SETTLEMENT_TRANSITIONS: Record<string, string[]> = {
  RECORDED: ["VERIFIED", "REJECTED", "REVERSED"],
  VERIFIED: ["SETTLED", "REVERSED"],
  SETTLED: ["REVERSED"],
  REVERSED: [],
  REJECTED: [],
};

export const TARIFF_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["PENDING_APPROVAL", "RETIRED"],
  PENDING_APPROVAL: ["ACTIVE", "REJECTED"],
  ACTIVE: ["RETIRED"],
  REJECTED: [],
  RETIRED: [],
};

export const REFUND_TRANSITIONS: Record<string, string[]> = {
  PENDING_APPROVAL: ["PROCESSED", "REJECTED"],
  APPROVED: ["PROCESSED", "REJECTED"],
  PROCESSED: [],
  REJECTED: [],
};

export function assertTariffTransition(current: string, target: string): void {
  if (current === target) return;
  const allowed = TARIFF_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_TARIFF_TRANSITION",
      detail: `A tariff in ${current} cannot move to ${target}.`,
    });
  }
}

export function assertRefundTransition(current: string, target: string): void {
  if (current === target) return;
  const allowed = REFUND_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_REFUND_TRANSITION",
      detail: `A refund in ${current} cannot move to ${target}.`,
    });
  }
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeTariffAmount(tariff: TariffCalculation, baseAmount: number): number {
  if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
    throw new BadRequestException({
      code: "INVALID_FEE_BASE",
      detail: "The fee base amount must be greater than zero.",
    });
  }
  let amount: number;
  switch (tariff.calculation) {
    case "FLAT":
      amount = Number(tariff.flatAmount ?? 0);
      break;
    case "PERCENTAGE":
      amount = (baseAmount * Number(tariff.ratePercent ?? 0)) / 100;
      break;
    case "PERCENTAGE_WITH_MIN":
      amount = (baseAmount * Number(tariff.ratePercent ?? 0)) / 100;
      if (tariff.minAmount != null) amount = Math.max(amount, Number(tariff.minAmount));
      break;
    case "PERCENTAGE_WITH_MIN_MAX":
      amount = (baseAmount * Number(tariff.ratePercent ?? 0)) / 100;
      if (tariff.minAmount != null) amount = Math.max(amount, Number(tariff.minAmount));
      if (tariff.maxAmount != null) amount = Math.min(amount, Number(tariff.maxAmount));
      break;
    default:
      throw new BadRequestException({
        code: "UNSUPPORTED_TARIFF_CALCULATION",
        detail: `Unknown tariff calculation ${tariff.calculation}.`,
      });
  }
  if (!Number.isFinite(amount) || amount < 0) {
    throw new BadRequestException({
      code: "INVALID_TARIFF_AMOUNT",
      detail: "The tariff produced an invalid amount.",
    });
  }
  return roundMoney(amount);
}

export function assertInvoiceTransition(current: string, target: string): void {
  if (current === target) return;
  const allowed = INVOICE_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_INVOICE_TRANSITION",
      detail: `An invoice in ${current} cannot move to ${target}.`,
    });
  }
}

export function assertSettlementTransition(current: string, target: string): void {
  if (current === target) return;
  const allowed = SETTLEMENT_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_SETTLEMENT_TRANSITION",
      detail: `A settlement in ${current} cannot move to ${target}.`,
    });
  }
}

export function deriveInvoiceStatus(totalAmount: number, amountPaid: number): string {
  if (totalAmount > 0 && amountPaid >= totalAmount) return "PAID";
  if (amountPaid > 0) return "PARTIALLY_PAID";
  return "ISSUED";
}
