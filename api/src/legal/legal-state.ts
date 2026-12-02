import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";

export const LEGAL_HOLD_STATUSES = {
  DRAFT: "DRAFT",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  ACTIVE: "ACTIVE",
  UNDER_REVIEW: "UNDER_REVIEW",
  RELEASE_REQUESTED: "RELEASE_REQUESTED",
  RELEASED: "RELEASED",
  REJECTED: "REJECTED",
} as const;

export type LegalHoldStatus =
  (typeof LEGAL_HOLD_STATUSES)[keyof typeof LEGAL_HOLD_STATUSES];

/**
 * A hold blocks release/deletion only once it is legally effective. A draft or a hold
 * awaiting approval is recorded but is not yet a legal restriction.
 */
export const BLOCKING_HOLD_STATUSES = [
  "ACTIVE",
  "UNDER_REVIEW",
  "RELEASE_REQUESTED",
] as const;

export const LEGAL_HOLD_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["PENDING_APPROVAL", "REJECTED"],
  PENDING_APPROVAL: ["ACTIVE", "REJECTED"],
  ACTIVE: ["UNDER_REVIEW", "RELEASE_REQUESTED"],
  UNDER_REVIEW: ["ACTIVE", "RELEASE_REQUESTED"],
  RELEASE_REQUESTED: ["RELEASED", "ACTIVE"],
  RELEASED: [],
  REJECTED: [],
};

export function assertLegalHoldTransition(current: string, target: string): void {
  const allowed = LEGAL_HOLD_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_LEGAL_HOLD_TRANSITION",
      detail: `Illegal legal-hold transition from ${current} to ${target}.`,
    });
  }
}

export function assertLegalHoldApprovalSeparation(input: {
  requestedByUserId: string;
  approverUserId: string;
}): void {
  if (!input.approverUserId || input.requestedByUserId === input.approverUserId) {
    throw new ForbiddenException({
      code: "SEPARATION_OF_DUTIES_VIOLATION",
      detail: "The requester cannot approve their own legal hold.",
    });
  }
}

export function assertLegalHoldReleaseSeparation(input: {
  requestedByUserId: string | null;
  releasedByUserId: string;
}): void {
  if (
    input.requestedByUserId &&
    input.requestedByUserId === input.releasedByUserId
  ) {
    throw new ForbiddenException({
      code: "SEPARATION_OF_DUTIES_VIOLATION",
      detail: "The officer who requested release cannot authorize the same release.",
    });
  }
}

export function validateLegalHoldDates(input: {
  effectiveDate: string;
  reviewDate?: string | null;
  expiryDate?: string | null;
}): void {
  const effective = new Date(input.effectiveDate);
  if (Number.isNaN(effective.getTime())) {
    throw new BadRequestException({
      code: "INVALID_EFFECTIVE_DATE",
      detail: "A valid effective date is required.",
    });
  }
  if (input.reviewDate) {
    const review = new Date(input.reviewDate);
    if (Number.isNaN(review.getTime()) || review < effective) {
      throw new BadRequestException({
        code: "INVALID_REVIEW_DATE",
        detail: "Review date cannot be before the effective date.",
      });
    }
  }
  if (input.expiryDate) {
    const expiry = new Date(input.expiryDate);
    if (Number.isNaN(expiry.getTime()) || expiry < effective) {
      throw new BadRequestException({
        code: "INVALID_EXPIRY_DATE",
        detail: "Expiry date cannot be before the effective date.",
      });
    }
  }
}

export const EVIDENCE_STATUSES = {
  ACTIVE: "ACTIVE",
  VOID: "VOID",
} as const;

export const EVIDENCE_CATEGORIES = [
  "CONTRACT",
  "AMENDMENT",
  "DEMAND_CORRESPONDENCE",
  "COURT_FILING",
  "IDENTITY",
  "FINANCIAL_RECORD",
  "TECHNICAL_RECORD",
  "OTHER",
] as const;

export type EvidenceCategory = (typeof EVIDENCE_CATEGORIES)[number];

export function assertEvidenceCategory(category: string): string {
  const normalized = (category ?? "").trim().toUpperCase().replaceAll(" ", "_");
  if (!EVIDENCE_CATEGORIES.includes(normalized as EvidenceCategory)) {
    throw new BadRequestException({
      code: "INVALID_EVIDENCE_CATEGORY",
      detail: `Evidence category must be one of: ${EVIDENCE_CATEGORIES.join(", ")}.`,
    });
  }
  return normalized;
}

export function assertEvidenceVoidAllowed(input: {
  activeLegalHold: boolean;
  status: string;
}): void {
  if (input.status !== "ACTIVE") {
    throw new ConflictException({
      code: "EVIDENCE_NOT_ACTIVE",
      detail: "Only active evidence can be voided.",
    });
  }
  if (input.activeLegalHold) {
    throw new ConflictException({
      code: "LEGAL_HOLD_ACTIVE",
      detail: "Evidence cannot be deleted or voided while a legal hold is active.",
    });
  }
}

export function assertDisputeTransition(current: string, target: string): void {
  const allowed: Record<string, string[]> = {
    OPEN: ["UNDER_REVIEW", "RESPONSE_REQUIRED", "CLOSED"],
    UNDER_REVIEW: ["RESPONSE_REQUIRED", "ESCALATED", "COURT_REFERRED", "RESOLVED", "CLOSED"],
    RESPONSE_REQUIRED: ["RESPONSE_SUBMITTED", "ESCALATED", "CLOSED"],
    RESPONSE_SUBMITTED: ["UNDER_REVIEW", "ESCALATED", "COURT_REFERRED", "RESOLVED"],
    ESCALATED: ["UNDER_REVIEW", "COURT_REFERRED", "RESOLVED"],
    COURT_REFERRED: ["RESOLVED", "CLOSED"],
    DECISION_ISSUED: ["APPEALED", "RESOLVED", "CLOSED"],
    APPEALED: ["UNDER_REVIEW", "RESOLVED", "CLOSED"],
    RESOLVED: ["CLOSED"],
    CLOSED: ["APPEALED"],
  };
  const transitions = allowed[current] ?? [];
  if (!transitions.includes(target)) {
    throw new ConflictException({
      code: "INVALID_DISPUTE_TRANSITION",
      detail: `Illegal dispute transition from ${current} to ${target}.`,
    });
  }
}

/** Judicial referral requires an authorised issuer/platform decision, never an automatic one. */
export function assertCourtReferralAllowed(input: {
  currentStatus: string;
  judicialCaseId?: string | null;
}): void {
  if (input.judicialCaseId) {
    throw new ConflictException({
      code: "DISPUTE_ALREADY_REFERRED",
      detail: "This dispute is already linked to a judicial case.",
    });
  }
  if (!["UNDER_REVIEW", "RESPONSE_SUBMITTED", "ESCALATED"].includes(input.currentStatus)) {
    throw new ConflictException({
      code: "DISPUTE_NOT_REFERRABLE",
      detail: `Dispute status ${input.currentStatus} does not permit court referral.`,
    });
  }
}

export function maskAccountNumber(value: string): string {
  const trimmed = (value ?? "").trim();
  if (trimmed.length <= 4) return "****";
  return `${"*".repeat(Math.max(trimmed.length - 4, 4))}${trimmed.slice(-4)}`;
}
