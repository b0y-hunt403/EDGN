/**
 * Typed DTOs mirroring the NGELP backend contract (`/api/v1`).
 *
 * These are the wire shapes only. Feature-level view models are derived in `src/features`.
 */

export type PageResponse<T> = {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
};

export type ApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "INFORMATION_REQUESTED"
  | "RETURNED"
  | "RECOMMENDED"
  | "APPROVED"
  | "REJECTED"
  | "WITHDRAWN"
  | "ISSUED"
  | "CLOSED";

export type GuaranteeStatus =
  | "ISSUED"
  | "ACTIVE"
  | "AMENDED"
  | "EXTENDED"
  | "UNDER_CLAIM"
  | "CLAIMED"
  | "PARTIALLY_SETTLED"
  | "RELEASE_REQUESTED"
  | "RELEASED"
  | "EXPIRED"
  | "DISCHARGED"
  | "CANCELLED"
  | "QUARANTINED"
  | "CLOSED";

export type RegistryState = "SUBMITTED" | "ISSUER_CONFIRMED" | "REGISTERED" | "DISPUTED" | "SUPERSEDED";

export type ClaimStatus =
  | "SUBMITTED"
  | "ACKNOWLEDGED"
  | "UNDER_REVIEW"
  | "INFORMATION_REQUESTED"
  | "APPROVED"
  | "PARTIALLY_APPROVED"
  | "REJECTED"
  | "PAYMENT_PENDING"
  | "PARTIALLY_SETTLED"
  | "SETTLED"
  | "WITHDRAWN"
  | "EXCEPTION";

export type DisputeStatus =
  | "SUBMITTED"
  | "ACKNOWLEDGED"
  | "UNDER_REVIEW"
  | "INFORMATION_REQUESTED"
  | "RESPONSE_SUBMITTED"
  | "INVESTIGATION"
  | "MEDIATION"
  | "DECISION_PENDING"
  | "RESOLVED"
  | "REJECTED"
  | "APPEALED"
  | "FINAL_DECISION"
  | "CLOSED";

export type ApprovalStage = "MAKER" | "CHECKER" | "APPROVER";
export type ApprovalTaskStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "APPROVED"
  | "REJECTED"
  | "RETURNED"
  | "CANCELLED";

export type InstitutionStatus =
  | "DRAFT"
  | "PENDING_VERIFICATION"
  | "VERIFIED"
  | "ACTIVE"
  | "SUSPENDED"
  | "TERMINATED";

export type InstitutionType =
  | "ISSUER"
  | "APPLICANT_ORGANIZATION"
  | "BENEFICIARY"
  | "REGULATOR"
  | "PLATFORM_OPERATOR";

export type ValidationIssue = {
  field: string;
  code: string;
  message: string;
  blocking: boolean;
};

export type ValidationOutcome = {
  ruleVersion: string;
  valid: boolean;
  issues: ValidationIssue[];
};

export type CaseEventDto = {
  eventType: string;
  title: string;
  description?: string;
  actorLabel?: string;
  fromStatus?: string;
  toStatus?: string;
  occurredAt: string;
  tone?: string;
};

export type InstitutionDto = {
  id: string;
  code: string;
  legalName: string;
  tradingName?: string;
  institutionType: InstitutionType;
  status: InstitutionStatus;
  registrationNumber?: string;
  licenceReference?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  contactEmail?: string;
  contactPhone?: string;
  integrationStatus?: string;
  dataSharingScope?: string;
  activatedAt?: string;
  statusReason?: string;
  createdAt?: string;
};

export type ProductActivationDto = {
  id: string;
  productId: string;
  productVersionId?: string;
  eligible: boolean;
  active: boolean;
  approvedBy?: string;
  approvedAt?: string;
  decisionReason?: string;
  evidenceReference?: string;
};

export type ProductDto = {
  id: string;
  code: string;
  name: string;
  guaranteeType: string;
  description?: string;
  active: boolean;
};

export type ProductDetailDto = {
  product: ProductDto;
  versions: Array<{
    id: string;
    versionNumber: number;
    status: string;
    effectiveFrom: string;
    effectiveTo?: string;
    defaultCurrency: string;
    legalSource?: string;
    legalSourceVersion?: string;
    rulePayload: string;
    requiredFields: string;
    requiredEvidence: string;
    changeSummary?: string;
    publishedBy?: string;
    publishedAt?: string;
  }>;
};

export type ApplicationSummaryDto = {
  id: string;
  reference: string;
  status: ApplicationStatus;
  applicantName: string;
  beneficiaryName: string;
  issuerName?: string;
  guaranteeType: string;
  amount: string;
  currency: string;
  priority: string;
  submittedAt?: string;
  slaDueAt?: string;
  rowVersion: string;
};

export type ApplicationDto = {
  id: string;
  reference: string;
  status: ApplicationStatus;
  applicantName: string;
  applicantRegistrationNumber?: string;
  beneficiaryName: string;
  beneficiaryRegistrationNumber?: string;
  beneficiaryInstitutionId?: string;
  issuerInstitutionId: string;
  issuerBranchCode?: string;
  issuerName?: string;
  applicantInstitutionName?: string;
  productCode: string;
  productVersionLabel: string;
  guaranteeType: string;
  guaranteeTypeName: string;
  amount: string;
  currency: string;
  contractReference?: string;
  contractTitle?: string;
  contractValue?: string;
  tenderReference?: string;
  procurementReference?: string;
  purpose?: string;
  requestedEffectiveDate: string;
  requestedExpiryDate: string;
  priority: string;
  assignedUserId?: string;
  submittedAt?: string;
  decidedAt?: string;
  issuerDecisionReference?: string;
  decisionReason?: string;
  slaDueAt?: string;
  externalReference?: string;
  rowVersion: string;
  createdAt?: string;
  updatedAt?: string;
  validation?: ValidationOutcome;
};

export type GuaranteeSummaryDto = {
  id: string;
  reference: string;
  issuerName?: string;
  applicantName: string;
  beneficiaryName: string;
  guaranteeType: string;
  amount: string;
  currency: string;
  status: GuaranteeStatus;
  registryState: RegistryState;
  issueDate: string;
  expiryDate: string;
  daysToExpiry: number;
  signatureStatus?: string;
  rowVersion: string;
};

export type GuaranteeDto = {
  id: string;
  reference: string;
  verificationCode: string;
  issuerName?: string;
  applicantName: string;
  applicantInstitutionId?: string;
  beneficiaryName: string;
  beneficiaryInstitutionId?: string;
  applicationReference?: string;
  issuerGuaranteeNumber?: string;
  productCode: string;
  productVersionLabel: string;
  guaranteeType: string;
  guaranteeTypeName: string;
  amount: string;
  outstandingAmount: string;
  claimedAmount?: string;
  settledAmount?: string;
  currency: string;
  issueDate: string;
  effectiveDate: string;
  expiryDate: string;
  status: GuaranteeStatus;
  registryState: RegistryState;
  contractReference?: string;
  contractTitle?: string;
  tenderReference?: string;
  signatureStatus?: string;
  publicAmountVisible: boolean;
  currentVersion: number;
  issuerConfirmedAt?: string;
  releasedAt?: string;
  dischargedAt?: string;
  closedAt?: string;
  quarantineReason?: string;
  daysToExpiry: number;
  rowVersion: string;
  createdAt?: string;
  updatedAt?: string;
};

export type GuaranteeVersionDto = {
  versionNumber: number;
  kind: string;
  effectiveFrom: string;
  effectiveTo?: string;
  amount?: string;
  currency?: string;
  expiryDate?: string;
  reason?: string;
  signedBy?: string;
  signedByRole?: string;
  signedAt?: string;
  documentChecksum?: string;
  signatureValidationResult?: string;
  current: boolean;
  supersedesVersionNumber?: number;
  issuerConfirmationReference?: string;
};

export type GuaranteeDetailDto = {
  guarantee: GuaranteeDto;
  versions: GuaranteeVersionDto[];
  statusHistory: Array<{
    fromStatus?: string;
    toStatus: string;
    source: string;
    actorId?: string;
    reason?: string;
    occurredAt: string;
    ruleVersion?: string;
  }>;
  timeline: CaseEventDto[];
  validation?: ValidationOutcome;
};

export type ClaimDto = {
  id: string;
  reference: string;
  guaranteeReference: string;
  guaranteeVersion?: number;
  issuerInstitutionId: string;
  beneficiaryName: string;
  amount: string;
  currency: string;
  reason: string;
  partial: boolean;
  status: ClaimStatus;
  presentedAt?: string;
  presentationDeadline?: string;
  decision?: string;
  approvedAmount?: string;
  rejectedAmount?: string;
  paymentReference?: string;
  paymentStatus?: string;
  settledAmount?: string;
  settlementStatusDate?: string;
  decisionReason?: string;
  decidedAt?: string;
};

export type DisputeDto = {
  id: string;
  caseNumber: string;
  caseType: string;
  subject: string;
  guaranteeReference?: string;
  claimReference?: string;
  contractReference?: string;
  status: DisputeStatus;
  priority: string;
  assignedUserId?: string;
  initiatedBy?: string;
  openedAt: string;
  slaDueAt?: string;
  closedAt?: string;
  guaranteeAmount?: string;
  claimedAmount?: string;
  settledAmount?: string;
  outstandingAmount?: string;
  evidenceCount: number;
};

export type ApprovalTaskDto = {
  id: string;
  reference: string;
  taskType: string;
  stage: ApprovalStage;
  status: ApprovalTaskStatus;
  objectType: string;
  objectId: string;
  objectReference?: string;
  requiredRole?: string;
  amount?: string;
  currency?: string;
  ruleVersion?: string;
  dueAt?: string;
  preparedByUserId?: string;
  decidedByUserId?: string;
  decidedAt?: string;
  decision?: string;
  decisionReason?: string;
  createdAt?: string;
};

export type DashboardDto = {
  institutionId?: string;
  institutionName?: string;
  asOf: string;
  applicationCount: number;
  openApplicationCount: number;
  guaranteeCount: number;
  activeGuaranteeCount: number;
  expiringGuaranteeCount: number;
  claimCount: number;
  openClaimCount: number;
  disputeCount: number;
  openDisputeCount: number;
  issuedFaceValue: string;
  outstandingValue: string;
  claimsValue: string;
};

export type PortfolioDto = {
  institutionId?: string;
  asOf: string;
  totalGuarantees: number;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
  issuedFaceValue: string;
  outstandingValue: string;
};

export type ExpiringGuaranteeDto = {
  id: string;
  reference: string;
  applicantName: string;
  beneficiaryName: string;
  expiryDate: string;
  daysToExpiry: number;
  outstandingAmount: string;
  currency: string;
  status: GuaranteeStatus;
};

export type AuditEventDto = {
  sequence: string;
  actorId?: string;
  actorRoles?: string;
  institutionId?: string;
  action: string;
  objectType: string;
  objectId?: string;
  objectReference?: string;
  outcome: string;
  ruleVersion?: string;
  occurredAt: string;
  correlationId?: string;
  entryHash: string;
};

export type PublicVerificationDto = {
  found: boolean;
  reference?: string;
  status?: string;
  registryState?: string;
  guaranteeType?: string;
  issuerName?: string;
  applicantName?: string;
  beneficiaryName?: string;
  currency?: string;
  amount?: string;
  issueDate?: string;
  expiryDate?: string;
  signatureStatus?: string;
  signatureVerified?: boolean;
  message: string;
  verifiedAt: string;
};