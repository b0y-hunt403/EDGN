import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";

export const APPLICATION_STATES = {
  DRAFT: "DRAFT",
  SUBMITTED: "SUBMITTED",
  PENDING_ROUTING: "PENDING_ROUTING",
  ROUTED_TO_ISSUER: "ROUTED_TO_ISSUER",
  ISSUER_ACKNOWLEDGED: "ISSUER_ACKNOWLEDGED",
  ISSUER_PROCESSING: "ISSUER_PROCESSING",
  ISSUER_INFORMATION_REQUIRED: "ISSUER_INFORMATION_REQUIRED",
  ISSUER_DECISION_PENDING: "ISSUER_DECISION_PENDING",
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
  ROUTED_TO_ISSUER: ["ISSUER_ACKNOWLEDGED", "ISSUER_PROCESSING", "PENDING_MAKER", "WITHDRAWN"],
  ISSUER_ACKNOWLEDGED: ["ISSUER_PROCESSING", "PENDING_MAKER", "ISSUER_DECISION_PENDING"],
  ISSUER_PROCESSING: ["ISSUER_INFORMATION_REQUIRED", "ISSUER_DECISION_PENDING", "ISSUER_APPROVED", "ISSUER_REJECTED", "PENDING_ISSUANCE_CONFIRMATION"],
  ISSUER_INFORMATION_REQUIRED: ["ISSUER_PROCESSING", "WITHDRAWN"],
  ISSUER_DECISION_PENDING: ["ISSUER_PROCESSING", "ISSUER_APPROVED", "ISSUER_REJECTED", "PENDING_ISSUANCE_CONFIRMATION"],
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

export const CLAIM_TRANSITIONS: Record<string, string[]> = {
  SUBMITTED: ["UNDER_REVIEW", "DOCUMENT_VERIFICATION", "REJECTED"],
  UNDER_REVIEW: ["DOCUMENT_VERIFICATION", "APPROVED", "PARTIALLY_APPROVED", "REJECTED"],
  DOCUMENT_VERIFICATION: ["APPROVED", "PARTIALLY_APPROVED", "REJECTED"],
  APPROVED: ["PAYMENT_PENDING", "SETTLED"],
  PARTIALLY_APPROVED: ["PAYMENT_PENDING", "SETTLED"],
  PAYMENT_PENDING: ["SETTLED"],
  SETTLED: [],
  REJECTED: [],
};

export function assertClaimTransitionAllowed(params: {
  currentStatus: string;
  targetStatus: string;
  claimAmount: number;
  approvedAmount?: number;
  reason?: string;
}): void {
  const { currentStatus, targetStatus, claimAmount, approvedAmount, reason } = params;
  const allowed = CLAIM_TRANSITIONS[currentStatus] ?? [];
  if (!allowed.includes(targetStatus)) {
    throw new ConflictException({
      code: "INVALID_STATE_TRANSITION",
      detail: `Illegal claim transition from ${currentStatus} to ${targetStatus}.`,
    });
  }
  if (targetStatus === "REJECTED" && (!reason || reason.trim().length < 3)) {
    throw new BadRequestException({
      code: "REASON_REQUIRED",
      detail: "A recorded reason (at least 3 characters) is required when rejecting a claim.",
    });
  }
  if (targetStatus === "PARTIALLY_APPROVED") {
    if (
      approvedAmount === undefined ||
      !Number.isFinite(approvedAmount) ||
      approvedAmount <= 0 ||
      approvedAmount >= claimAmount
    ) {
      throw new BadRequestException({
        code: "INVALID_PARTIAL_AMOUNT",
        detail: "Partial approval requires an approvedAmount greater than 0 and less than the claimed amount.",
      });
    }
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException({
        code: "REASON_REQUIRED",
        detail: "A recorded reason (at least 3 characters) is required for partial claim approval.",
      });
    }
  }
}

export function toIsoDateOnly(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function assertLifecycleRequestValid(params: {
  requestType: string;
  guaranteeStatus: string;
  dischargeStatus: string;
  currentExpiryDate: unknown;
  effectiveDate?: unknown;
  proposedExpiryDate?: string;
  requestedValue?: string;
  proposedAmount?: number;
}): void {
  const {
    requestType,
    guaranteeStatus,
    dischargeStatus,
    currentExpiryDate,
    effectiveDate,
    proposedExpiryDate,
    requestedValue,
    proposedAmount,
  } = params;

  if (
    dischargeStatus === "DISCHARGED" ||
    guaranteeStatus === "RELEASED" ||
    guaranteeStatus === "DISCHARGED"
  ) {
    throw new ConflictException({
      code: "GUARANTEE_DISCHARGED",
      detail: "Released or discharged guarantees cannot receive new lifecycle requests.",
    });
  }

  const currentExpiry = toIsoDateOnly(currentExpiryDate);
  const effective = toIsoDateOnly(effectiveDate);

  if (requestType === "Extension") {
    const candidate = toIsoDateOnly(proposedExpiryDate || requestedValue);
    if (!isValidIsoDate(candidate)) {
      throw new BadRequestException({
        code: "INVALID_EXTENSION_DATE",
        detail: "Extension requests require a valid proposedExpiryDate (YYYY-MM-DD).",
      });
    }
    if (currentExpiry && candidate <= currentExpiry) {
      throw new BadRequestException({
        code: "INVALID_EXTENSION_DATE",
        detail: `Proposed expiry date (${candidate}) must be strictly later than current expiry (${currentExpiry}).`,
      });
    }
  }

  if (requestType === "Amendment") {
    const hasAmount = proposedAmount !== undefined && proposedAmount !== null;
    const candidateExpiry = proposedExpiryDate ? toIsoDateOnly(proposedExpiryDate) : "";
    if (!hasAmount && !candidateExpiry && !requestedValue?.trim()) {
      throw new BadRequestException({
        code: "INVALID_AMENDMENT",
        detail: "Amendment requests must specify a proposedAmount, proposedExpiryDate, or requestedValue.",
      });
    }
    if (hasAmount && (!Number.isFinite(proposedAmount) || Number(proposedAmount) <= 0)) {
      throw new BadRequestException({
        code: "INVALID_AMENDMENT_AMOUNT",
        detail: "Proposed amendment amount must be greater than zero.",
      });
    }
    if (candidateExpiry) {
      if (!isValidIsoDate(candidateExpiry)) {
        throw new BadRequestException({
          code: "INVALID_AMENDMENT_DATE",
          detail: "Proposed amendment expiry date must be a valid YYYY-MM-DD date.",
        });
      }
      if (effective && candidateExpiry <= effective) {
        throw new BadRequestException({
          code: "INVALID_AMENDMENT_DATE",
          detail: `Proposed expiry date (${candidateExpiry}) must be later than effective date (${effective}).`,
        });
      }
    }
  }
}

export function assertLifecycleDecisionAllowed(params: {
  currentStatus: string;
  requestType: string;
  decision: string;
  currentExpiryDate: unknown;
  proposedExpiryDate?: unknown;
  requestedValue?: string | null;
  proposedAmount?: unknown;
}): void {
  const {
    currentStatus,
    requestType,
    decision,
    currentExpiryDate,
    proposedExpiryDate,
    requestedValue,
    proposedAmount,
  } = params;

  if (currentStatus !== "PENDING_APPROVAL") {
    throw new ConflictException({
      code: "INVALID_STATE_TRANSITION",
      detail: `Lifecycle request is already ${currentStatus} and cannot be decided again.`,
    });
  }

  if (decision === "APPROVED" && requestType === "Extension") {
    const currentExpiry = toIsoDateOnly(currentExpiryDate);
    const nextExpiry = toIsoDateOnly(proposedExpiryDate || requestedValue);
    if (!isValidIsoDate(nextExpiry) || (currentExpiry && nextExpiry <= currentExpiry)) {
      throw new ConflictException({
        code: "INVALID_EXTENSION_DATE",
        detail: `Cannot approve extension: target expiry (${nextExpiry || "missing"}) is not later than current expiry (${currentExpiry}).`,
      });
    }
  }

  if (decision === "APPROVED" && requestType === "Amendment") {
    if (proposedAmount !== null && proposedAmount !== undefined && Number(proposedAmount) <= 0) {
      throw new ConflictException({
        code: "INVALID_AMENDMENT_AMOUNT",
        detail: "Cannot approve amendment with non-positive proposed amount.",
      });
    }
  }
}

export function assertDisputeDecisionAllowed(params: {
  currentStatus: string;
  isAppeal?: boolean;
}): void {
  if (params.currentStatus === "CLOSED" && !params.isAppeal) {
    throw new ConflictException({
      code: "INVALID_STATE_TRANSITION",
      detail: "Closed disputes cannot receive new decisions unless reopened via appeal.",
    });
  }
}

export const WORKFLOW_MODES = [
  "INTERNAL_NGELP",
  "EXTERNAL_ISSUER",
  "SIMPLIFIED_INTERNAL",
  "MANUAL_AUTHORIZED",
] as const;

export const CANONICAL_EXCHANGE_MILESTONES = [
  "DRAFT",
  "SUBMITTED",
  "ROUTED_TO_ISSUER",
  "ISSUER_ACKNOWLEDGED",
  "ISSUER_PROCESSING",
  "ISSUER_INFORMATION_REQUIRED",
  "ISSUER_DECISION_PENDING",
  "ISSUER_APPROVED",
  "ISSUER_REJECTED",
  "PENDING_ISSUANCE_CONFIRMATION",
  "ISSUER_CONFIRMED",
  "PENDING_REGISTRY_VALIDATION",
  "REGISTRY_EXCEPTION",
  "REGISTERED",
  "DELIVERED_TO_BENEFICIARY",
  "WITHDRAWN",
  "CANCELLED",
  "EXPIRED_UNISSUED",
  "CLOSED",
] as const;

const CANONICAL_SET = new Set<string>(CANONICAL_EXCHANGE_MILESTONES);

export interface WorkflowStageInput {
  stageCode: string;
  stageName: string;
  stageOrder: number;
  canonicalStatus: string;
  queueLabel?: string | null;
  requiredRoles?: string[];
  requiredPermissions?: string[];
  requiredEvidence?: Array<{ code: string; label?: string; mandatory?: boolean }>;
  decisionAuthority?: {
    canApprove?: boolean;
    canReject?: boolean;
    maxAmount?: number | null;
  };
  assignmentPolicy?: Record<string, unknown>;
  isDecisionStage?: boolean;
  isTerminal?: boolean;
  isExternal?: boolean;
}

export interface WorkflowTransitionInput {
  actionCode: string;
  actionLabel: string;
  fromStageCode: string;
  toStageCode: string;
  toCanonicalStatus: string;
  requiredRoles?: string[];
  requiredPermissions?: string[];
  requiredEvidence?: string[];
  requireReason?: boolean;
  requireDecisionRef?: boolean;
  sodDisallowedPreviousStages?: string[];
  allowedSources?: string[];
  buttonTone?: string;
}

export interface WorkflowGraphInput {
  workflowMode: string;
  initialIssuerStage: string;
  stages: WorkflowStageInput[];
  transitions: WorkflowTransitionInput[];
  issuanceConfirmationPolicy?: {
    requireSignedArtifact?: boolean;
    requireDigest?: boolean;
    allowedChannels?: string[];
  };
  governanceLocked?: boolean;
}

export function validateWorkflowGraph(graph: WorkflowGraphInput): void {
  if (!/^[A-Z0-9_]{3,40}$/.test(graph.workflowMode)) {
    throw new BadRequestException({
      code: "INVALID_WORKFLOW_MODE",
      detail: "workflowMode must be an uppercase identifier (3-40 chars).",
    });
  }
  if (!Array.isArray(graph.stages) || graph.stages.length === 0) {
    throw new BadRequestException({
      code: "WORKFLOW_STAGES_REQUIRED",
      detail: "Workflow definition must contain at least one stage.",
    });
  }
  const stageCodes = new Set<string>();
  for (const s of graph.stages) {
    if (!s.stageCode || !/^[A-Z0-9_]{2,80}$/.test(s.stageCode)) {
      throw new BadRequestException({
        code: "INVALID_STAGE_CODE",
        detail: `Invalid workflow stage code: ${s.stageCode}`,
      });
    }
    if (stageCodes.has(s.stageCode)) {
      throw new BadRequestException({
        code: "DUPLICATE_STAGE_CODE",
        detail: `Duplicate stage code: ${s.stageCode}`,
      });
    }
    if (!CANONICAL_SET.has(s.canonicalStatus)) {
      throw new BadRequestException({
        code: "INVALID_CANONICAL_STATUS",
        detail: `Stage ${s.stageCode} references unsupported canonical status ${s.canonicalStatus}.`,
      });
    }
    stageCodes.add(s.stageCode);
  }
  if (!stageCodes.has(graph.initialIssuerStage)) {
    throw new BadRequestException({
      code: "INVALID_INITIAL_STAGE",
      detail: `initialIssuerStage (${graph.initialIssuerStage}) is not present in stages.`,
    });
  }

  let hasApprovalOutcome = false;
  let hasRejectionOutcome = false;
  for (const t of graph.transitions ?? []) {
    if (!stageCodes.has(t.fromStageCode) || !stageCodes.has(t.toStageCode)) {
      throw new BadRequestException({
        code: "ORPHAN_WORKFLOW_TRANSITION",
        detail: `Transition ${t.actionCode} references unknown stage (${t.fromStageCode} -> ${t.toStageCode}).`,
      });
    }
    if (!CANONICAL_SET.has(t.toCanonicalStatus)) {
      throw new BadRequestException({
        code: "INVALID_CANONICAL_STATUS",
        detail: `Transition ${t.actionCode} targets unsupported canonical status ${t.toCanonicalStatus}.`,
      });
    }
    if (
      t.toCanonicalStatus === APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION ||
      t.toCanonicalStatus === APPLICATION_STATES.ISSUER_APPROVED
    ) {
      hasApprovalOutcome = true;
    }
    if (t.toCanonicalStatus === APPLICATION_STATES.ISSUER_REJECTED) {
      hasRejectionOutcome = true;
    }
    // Enforce core NGELP invariant: no workflow transition can skip directly to REGISTERED or DELIVERED_TO_BENEFICIARY
    if (
      t.toCanonicalStatus === APPLICATION_STATES.REGISTERED ||
      t.toCanonicalStatus === APPLICATION_STATES.DELIVERED_TO_BENEFICIARY ||
      t.toCanonicalStatus === APPLICATION_STATES.ISSUER_CONFIRMED
    ) {
      throw new ForbiddenException({
        code: "ISSUANCE_CONFIRMATION_BYPASS_FORBIDDEN",
        detail: `Workflow transitions cannot bypass authoritative issuance confirmation to set ${t.toCanonicalStatus}.`,
      });
    }
  }

  if (!hasApprovalOutcome || !hasRejectionOutcome) {
    throw new BadRequestException({
      code: "INCOMPLETE_WORKFLOW_DECISIONS",
      detail: "Workflow definition must include transitions reaching issuer approval (pending issuance confirmation) and rejection.",
    });
  }

  const confPol = graph.issuanceConfirmationPolicy;
  if (confPol && (confPol.requireSignedArtifact === false || confPol.requireDigest === false)) {
    throw new ForbiddenException({
      code: "MANDATORY_GOVERNANCE_LOCKED",
      detail: "Mandatory signed instrument and SHA-256 digest issuance confirmation requirements cannot be disabled.",
    });
  }
}

export function evaluateStageTransition(params: {
  stages: WorkflowStageInput[];
  transitions: WorkflowTransitionInput[];
  currentStageCode: string;
  actionCode: string;
  sourceChannel: "PORTAL" | "INTEGRATION_API" | "MANUAL_AUTHORIZED" | "SANDBOX_ADAPTER";
  actor: {
    sub: string;
    role: string;
    permissions: string[];
  };
  applicationAmount: number;
  stageActors: Record<string, string>;
  reason?: string;
  issuerDecisionReference?: string;
  evidenceRefs?: string[];
}) {
  const {
    stages,
    transitions,
    currentStageCode,
    actionCode,
    sourceChannel,
    actor,
    applicationAmount,
    stageActors,
    reason,
    issuerDecisionReference,
    evidenceRefs = [],
  } = params;

  const transition = transitions.find(
    (t) => t.fromStageCode === currentStageCode && t.actionCode === actionCode,
  );
  if (!transition) {
    throw new ConflictException({
      code: "INVALID_STAGE_TRANSITION",
      detail: `Action ${actionCode} is not permitted from issuer stage ${currentStageCode}.`,
    });
  }

  const targetStage = stages.find((s) => s.stageCode === transition.toStageCode);
  if (!targetStage) {
    throw new ConflictException({
      code: "INVALID_STAGE_TRANSITION",
      detail: `Target stage ${transition.toStageCode} is not defined in workflow version.`,
    });
  }

  const allowedSources = transition.allowedSources ?? ["PORTAL", "INTEGRATION_API", "MANUAL_AUTHORIZED"];
  if (!allowedSources.includes(sourceChannel)) {
    throw new ForbiddenException({
      code: "SOURCE_CHANNEL_NOT_PERMITTED",
      detail: `Action ${actionCode} cannot be executed via ${sourceChannel}.`,
    });
  }

  const requiredRoles = transition.requiredRoles ?? [];
  if (requiredRoles.length > 0 && !requiredRoles.includes(actor.role)) {
    throw new ForbiddenException({
      code: "WORKFLOW_ROLE_FORBIDDEN",
      detail: `Role ${actor.role} is not authorized to perform ${actionCode} at stage ${currentStageCode}.`,
    });
  }

  const requiredPerms = transition.requiredPermissions ?? [];
  if (requiredPerms.length > 0) {
    const missing = requiredPerms.filter((p) => !actor.permissions.includes(p));
    if (missing.length > 0) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: `Missing required permissions for ${actionCode}: ${missing.join(", ")}.`,
      });
    }
  }

  const fromStage = stages.find((s) => s.stageCode === currentStageCode);
  if (
    fromStage?.decisionAuthority?.maxAmount !== null &&
    fromStage?.decisionAuthority?.maxAmount !== undefined &&
    applicationAmount > Number(fromStage.decisionAuthority.maxAmount)
  ) {
    throw new ForbiddenException({
      code: "AUTHORITY_LIMIT_EXCEEDED",
      detail: `Application amount (${applicationAmount}) exceeds stage decision authority limit (${fromStage.decisionAuthority.maxAmount}).`,
    });
  }

  if (actor.role !== "INTEGRATION_SERVICE") {
    for (const prevStage of transition.sodDisallowedPreviousStages ?? []) {
      if (stageActors[prevStage] && stageActors[prevStage] === actor.sub) {
        throw new ForbiddenException({
          code: "SEPARATION_OF_DUTIES_VIOLATION",
          detail: `Separation of Duties violation: the same user cannot execute ${actionCode} after executing stage ${prevStage}.`,
        });
      }
    }
  }

  if (transition.requireReason && (!reason || reason.trim().length < 3)) {
    throw new BadRequestException({
      code: "REASON_REQUIRED",
      detail: `A recorded reason (at least 3 characters) is required for ${actionCode}.`,
    });
  }

  if (transition.requireDecisionRef && (!issuerDecisionReference || issuerDecisionReference.trim().length < 2)) {
    throw new BadRequestException({
      code: "DECISION_REFERENCE_REQUIRED",
      detail: `An issuer decision reference is required for ${actionCode}.`,
    });
  }

  const reqEvidence = transition.requiredEvidence ?? [];
  if (reqEvidence.length > 0) {
    const missingEv = reqEvidence.filter((ev) => !evidenceRefs.includes(ev));
    if (missingEv.length > 0) {
      throw new BadRequestException({
        code: "REQUIRED_EVIDENCE_MISSING",
        detail: `Missing required supporting evidence for ${actionCode}: ${missingEv.join(", ")}.`,
      });
    }
  }

  const isApproved =
    transition.toCanonicalStatus === APPLICATION_STATES.PENDING_ISSUANCE_CONFIRMATION ||
    transition.toCanonicalStatus === APPLICATION_STATES.ISSUER_APPROVED;
  const isRejected = transition.toCanonicalStatus === APPLICATION_STATES.ISSUER_REJECTED;

  return {
    fromStageCode: currentStageCode,
    nextStageCode: transition.toStageCode,
    nextCanonicalStatus: transition.toCanonicalStatus,
    actionLabel: transition.actionLabel,
    isApproved,
    isRejected,
  };
}
