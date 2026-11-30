import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";

export const APPLICATION_STATES = {
  DRAFT: "DRAFT",
  SUBMITTED: "SUBMITTED",
  PENDING_ROUTING: "PENDING_ROUTING",
  ROUTED_TO_ISSUER: "ROUTED_TO_ISSUER",
  ISSUER_ACKNOWLEDGED: "ISSUER_ACKNOWLEDGED",
  PENDING_MAKER: "PENDING_MAKER",
  MAKER_IN_REVIEW: "MAKER_IN_REVIEW",
  RETURNED_TO_APPLICANT: "RETURNED_TO_APPLICANT",
  PENDING_CHECKER: "PENDING_CHECKER",
  CHECKER_IN_REVIEW: "CHECKER_IN_REVIEW",
  RETURNED_TO_MAKER: "RETURNED_TO_MAKER",
  PENDING_APPROVER: "PENDING_APPROVER",
  APPROVER_IN_REVIEW: "APPROVER_IN_REVIEW",
  ISSUER_APPROVED: "ISSUER_APPROVED",
  ISSUER_REJECTED: "ISSUER_REJECTED",
  PENDING_ISSUANCE_CONFIRMATION: "PENDING_ISSUANCE_CONFIRMATION",
  ISSUER_CONFIRMED: "ISSUER_CONFIRMED",
  PENDING_REGISTRY_VALIDATION: "PENDING_REGISTRY_VALIDATION",
  REGISTRY_EXCEPTION: "REGISTRY_EXCEPTION",
  REGISTERED: "REGISTERED",
  DELIVERED_TO_BENEFICIARY: "DELIVERED_TO_BENEFICIARY",
  WITHDRAWN: "WITHDRAWN",
  CANCELLED: "CANCELLED",
  EXPIRED_UNISSUED: "EXPIRED_UNISSUED",
  CLOSED: "CLOSED",
} as const;

export type ApplicationWorkflowState =
  (typeof APPLICATION_STATES)[keyof typeof APPLICATION_STATES];

/** Maps legacy status names onto canonical workflow states for backward compatibility. */
export function normalizeApplicationStatus(raw: string): string {
  switch (raw) {
    case "UNDER_REVIEW":
      return APPLICATION_STATES.MAKER_IN_REVIEW;
    case "MORE_INFORMATION_REQUIRED":
      return APPLICATION_STATES.RETURNED_TO_APPLICANT;
    case "APPROVED":
    case "PENDING_SIGNATURE":
      return APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION;
    case "ISSUED":
      return APPLICATION_STATES.REGISTERED;
    case "REJECTED":
      return APPLICATION_STATES.ISSUER_REJECTED;
    default:
      return raw;
  }
}

export const TERMINAL_APPLICATION_STATES = new Set<string>([
  APPLICATION_STATES.ISSUER_REJECTED,
  APPLICATION_STATES.WITHDRAWN,
  APPLICATION_STATES.CANCELLED,
  APPLICATION_STATES.EXPIRED_UNISSUED,
  APPLICATION_STATES.CLOSED,
  APPLICATION_STATES.REGISTERED,
  APPLICATION_STATES.DELIVERED_TO_BENEFICIARY,
]);

export const WORKFLOW_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN", "CANCELLED"],
  SUBMITTED: ["PENDING_ROUTING", "ROUTED_TO_ISSUER", "PENDING_MAKER", "WITHDRAWN"],
  PENDING_ROUTING: ["ROUTED_TO_ISSUER", "CANCELLED"],
  ROUTED_TO_ISSUER: ["ISSUER_ACKNOWLEDGED", "PENDING_MAKER", "WITHDRAWN"],
  ISSUER_ACKNOWLEDGED: ["PENDING_MAKER"],
  PENDING_MAKER: ["MAKER_IN_REVIEW", "RETURNED_TO_APPLICANT", "PENDING_CHECKER", "WITHDRAWN"],
  MAKER_IN_REVIEW: ["RETURNED_TO_APPLICANT", "PENDING_CHECKER"],
  RETURNED_TO_APPLICANT: ["PENDING_MAKER", "WITHDRAWN"],
  PENDING_CHECKER: ["CHECKER_IN_REVIEW", "RETURNED_TO_MAKER", "PENDING_APPROVER"],
  CHECKER_IN_REVIEW: ["RETURNED_TO_MAKER", "PENDING_APPROVER"],
  RETURNED_TO_MAKER: ["MAKER_IN_REVIEW", "PENDING_CHECKER"],
  PENDING_APPROVER: ["APPROVER_IN_REVIEW", "ISSUER_APPROVED", "ISSUER_REJECTED", "RETURNED_TO_MAKER"],
  APPROVER_IN_REVIEW: ["ISSUER_APPROVED", "ISSUER_REJECTED", "RETURNED_TO_MAKER"],
  ISSUER_APPROVED: ["PENDING_ISSUANCE_CONFIRMATION"],
  PENDING_ISSUANCE_CONFIRMATION: ["ISSUER_CONFIRMED", "REGISTRY_EXCEPTION", "EXPIRED_UNISSUED"],
  ISSUER_CONFIRMED: ["PENDING_REGISTRY_VALIDATION", "REGISTRY_EXCEPTION"],
  PENDING_REGISTRY_VALIDATION: ["REGISTERED", "REGISTRY_EXCEPTION"],
  REGISTRY_EXCEPTION: ["PENDING_ISSUANCE_CONFIRMATION", "CANCELLED"],
  REGISTERED: ["DELIVERED_TO_BENEFICIARY", "CLOSED"],
  DELIVERED_TO_BENEFICIARY: ["CLOSED"],
};

export const REASONS_REQUIRED_STATES = new Set<string>([
  APPLICATION_STATES.RETURNED_TO_APPLICANT,
  APPLICATION_STATES.RETURNED_TO_MAKER,
  APPLICATION_STATES.ISSUER_REJECTED,
  APPLICATION_STATES.WITHDRAWN,
  APPLICATION_STATES.CANCELLED,
]);

export function assertTransitionAllowed(
  currentRaw: string,
  target: string,
  reason?: string,
): string {
  const current = normalizeApplicationStatus(currentRaw);
  if (TERMINAL_APPLICATION_STATES.has(current) && current !== APPLICATION_STATES.REGISTERED) {
    throw new ConflictException({
      code: "INVALID_STATE_TRANSITION",
      detail: `Application is in terminal state ${current} and cannot transition to ${target}.`,
    });
  }
  const allowed = WORKFLOW_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_STATE_TRANSITION",
      detail: `Illegal workflow transition from ${current} to ${target}.`,
    });
  }
  if (REASONS_REQUIRED_STATES.has(target) && (!reason || reason.trim().length < 3)) {
    throw new BadRequestException({
      code: "REASON_REQUIRED",
      detail: `A recorded reason (at least 3 characters) is required when transitioning to ${target}.`,
    });
  }
  return current;
}

export function assertSeparationOfDuties(params: {
  stage: "CHECKER" | "APPROVER" | "CONFIRMATION";
  actorUserId: string;
  makerUserId: string | null;
  checkerUserId: string | null;
}): void {
  const { stage, actorUserId, makerUserId, checkerUserId } = params;
  if (stage === "CHECKER" && makerUserId && makerUserId === actorUserId) {
    throw new ForbiddenException({
      code: "SEPARATION_OF_DUTIES_VIOLATION",
      detail: "Maker cannot perform independent Checker review on their own application.",
    });
  }
  if (stage === "APPROVER") {
    if (makerUserId && makerUserId === actorUserId) {
      throw new ForbiddenException({
        code: "SEPARATION_OF_DUTIES_VIOLATION",
        detail: "Maker cannot approve their own application.",
      });
    }
    if (checkerUserId && checkerUserId === actorUserId) {
      throw new ForbiddenException({
        code: "SEPARATION_OF_DUTIES_VIOLATION",
        detail: "Checker cannot act as Approver on an application they checked.",
      });
    }
  }
  if (stage === "CONFIRMATION" && makerUserId && makerUserId === actorUserId) {
    throw new ForbiddenException({
      code: "SEPARATION_OF_DUTIES_VIOLATION",
      detail: "Maker cannot confirm issuance for an application they prepared.",
    });
  }
}
