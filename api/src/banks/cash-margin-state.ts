import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";

export const CASH_MARGIN_METHODS = {
  TRANSFER_TO_CASH_MARGIN_ACCOUNT: "TRANSFER_TO_CASH_MARGIN_ACCOUNT",
  BLOCK_IN_APPLICANT_ACCOUNT: "BLOCK_IN_APPLICANT_ACCOUNT",
} as const;

export type CashMarginMethod =
  (typeof CASH_MARGIN_METHODS)[keyof typeof CASH_MARGIN_METHODS];

export const CASH_MARGIN_TXN_STATUSES = {
  INITIATED: "INITIATED",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  PROCESSING: "PROCESSING",
  SUCCESS: "SUCCESS",
  FAILED: "FAILED",
  REJECTED: "REJECTED",
  RELEASE_REQUESTED: "RELEASE_REQUESTED",
  RELEASE_APPROVED: "RELEASE_APPROVED",
  REFUNDED: "REFUNDED",
  REVERSED: "REVERSED",
} as const;

export type CashMarginTransactionStatus =
  (typeof CASH_MARGIN_TXN_STATUSES)[keyof typeof CASH_MARGIN_TXN_STATUSES];

export const CASH_MARGIN_ACTIONS = {
  TRANSFER: "TRANSFER",
  HOLD: "HOLD",
  RELEASE: "RELEASE",
  REFUND: "REFUND",
} as const;

export type CashMarginAction =
  (typeof CASH_MARGIN_ACTIONS)[keyof typeof CASH_MARGIN_ACTIONS];

/**
 * Allowed transaction transitions. A transaction can never jump from INITIATED straight
 * to SUCCESS: authorization and an adapter execution confirmation are both mandatory.
 */
export const CASH_MARGIN_TRANSITIONS: Record<string, string[]> = {
  INITIATED: ["PENDING_APPROVAL", "REJECTED", "FAILED"],
  PENDING_APPROVAL: ["APPROVED", "REJECTED", "FAILED"],
  APPROVED: ["PROCESSING", "FAILED"],
  PROCESSING: ["SUCCESS", "FAILED", "REVERSED"],
  SUCCESS: ["RELEASE_REQUESTED", "REFUNDED", "REVERSED"],
  FAILED: ["PENDING_APPROVAL", "REJECTED", "REVERSED"],
  REJECTED: [],
  RELEASE_REQUESTED: ["RELEASE_APPROVED", "REJECTED", "FAILED"],
  RELEASE_APPROVED: ["PROCESSING", "FAILED"],
  REFUNDED: ["REVERSED"],
  REVERSED: [],
};

export function assertCashMarginTransition(current: string, target: string): void {
  const allowed = CASH_MARGIN_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_CASH_MARGIN_TRANSITION",
      detail: `Illegal cash-margin transition from ${current} to ${target}.`,
    });
  }
}

/** Maker, checker and approver must be three distinct actors. */
export function assertSeparationOfDuties(
  initiatedByUserId: string,
  approverUserId: string,
): void {
  if (!approverUserId || initiatedByUserId === approverUserId) {
    throw new ForbiddenException({
      code: "SEPARATION_OF_DUTIES_VIOLATION",
      detail: "The same actor cannot initiate and approve a cash-margin transaction.",
    });
  }
}

export function computeMarginAmount(
  guaranteeAmount: number,
  marginPercentage?: number | null,
  explicitMarginAmount?: number | null,
): number {
  if (!Number.isFinite(guaranteeAmount) || guaranteeAmount <= 0) {
    throw new BadRequestException({
      code: "INVALID_GUARANTEE_AMOUNT",
      detail: "Guarantee amount must be greater than zero.",
    });
  }
  let amount: number;
  if (explicitMarginAmount !== undefined && explicitMarginAmount !== null) {
    amount = explicitMarginAmount;
  } else if (marginPercentage !== undefined && marginPercentage !== null) {
    if (marginPercentage < 0 || marginPercentage > 100) {
      throw new BadRequestException({
        code: "INVALID_MARGIN_PERCENTAGE",
        detail: "Margin percentage must be between 0 and 100.",
      });
    }
    amount = (guaranteeAmount * marginPercentage) / 100;
  } else {
    throw new BadRequestException({
      code: "MARGIN_REQUIRED",
      detail: "Provide either a margin percentage or a margin amount.",
    });
  }
  if (amount <= 0) {
    throw new BadRequestException({
      code: "INVALID_MARGIN_AMOUNT",
      detail: "Cash margin amount must be greater than zero.",
    });
  }
  if (amount > guaranteeAmount) {
    throw new BadRequestException({
      code: "MARGIN_EXCEEDS_GUARANTEE",
      detail: "Cash margin cannot exceed the guarantee amount.",
    });
  }
  return Math.round(amount * 100) / 100;
}

/**
 * Release/refund is blocked while any claim, open dispute, or legal hold is active.
 * Core Banking remains authoritative for the actual release.
 */
export function assertReleaseAllowed(input: {
  guaranteeStatus: string | null | undefined;
  activeClaims: number;
  openDisputes: number;
  legalHold: boolean;
}): void {
  if (input.legalHold) {
    throw new ConflictException({
      code: "LEGAL_HOLD_ACTIVE",
      detail: "Cash margin cannot be released while a legal hold is active.",
    });
  }
  if (input.activeClaims > 0) {
    throw new ConflictException({
      code: "ACTIVE_CLAIM_EXISTS",
      detail: "Cash margin cannot be released while a claim is active.",
    });
  }
  if (input.openDisputes > 0) {
    throw new ConflictException({
      code: "OPEN_DISPUTE_EXISTS",
      detail: "Cash margin cannot be released while a dispute is open.",
    });
  }
  const status = (input.guaranteeStatus ?? "").toUpperCase();
  if (status && !["EXPIRED", "RELEASED", "DISCHARGED", "CLOSED", "CANCELLED"].includes(status)) {
    throw new ConflictException({
      code: "GUARANTEE_NOT_RELEASABLE",
      detail: `Guarantee status ${status} does not permit cash-margin release.`,
    });
  }
}

/** Only expose the last four digits of an account number. */
export function maskAccountNumber(accountNumber: string): string {
  const trimmed = (accountNumber ?? "").trim();
  if (trimmed.length <= 4) return "****";
  return `${"*".repeat(Math.max(trimmed.length - 4, 4))}${trimmed.slice(-4)}`;
}
