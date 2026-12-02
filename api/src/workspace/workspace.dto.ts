import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

export const GUARANTEE_TYPES = [
  "Bid Guarantee",
  "Bid/Tender Guarantee",
  "Performance Guarantee",
  "Advance Payment Guarantee",
  "Retention Guarantee",
  "Payment Guarantee",
  "Suppliers' Credit Guarantee",
  "Customs Duty Guarantee",
  "Customs Dispute Guarantee",
  "Customs Guarantee",
  "Loan / Credit Guarantee",
  "Shipping / Steamer's Guarantee",
  "Foreign Bank Guarantee",
  "Other Contract Guarantee",
  "Other",
] as const;

export class CreateApplicationDto {
  @IsIn(GUARANTEE_TYPES, { message: "Choose a supported guarantee type." })
  guaranteeType!: string;

  @IsOptional()
  @IsString()
  productCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  applicantName?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(250)
  beneficiaryName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(250)
  issuerName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  issuerCode?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1, { message: "Enter a guarantee amount greater than zero." })
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contractReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  contractTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  tenderReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  procurementReference?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  tenderValue?: number;

  @IsOptional()
  @IsString()
  effectiveDate?: string;

  @IsOptional()
  @IsString()
  expiryDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  purpose?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  branch?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  procurementAuthority?: string;

  @IsOptional()
  @IsString()
  bidClosingDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  prescribedForm?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  beneficiaryTin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  beneficiaryContactEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  applicantRepName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  applicantRepEmail?: string;

  @IsOptional()
  @IsIn(["DRAFT", "SUBMITTED"])
  initialStatus?: "DRAFT" | "SUBMITTED";

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  documents?: string[];
}

export class UpdateDraftApplicationDto {
  @IsOptional()
  @IsString()
  guaranteeType?: string;

  @IsOptional()
  @IsString()
  productCode?: string;

  @IsOptional()
  @IsString()
  beneficiaryName?: string;

  @IsOptional()
  @IsString()
  issuerName?: string;

  @IsOptional()
  @IsString()
  issuerCode?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @IsOptional()
  @IsString()
  contractReference?: string;

  @IsOptional()
  @IsString()
  contractTitle?: string;

  @IsOptional()
  @IsString()
  tenderReference?: string;

  @IsOptional()
  @IsString()
  procurementReference?: string;

  @IsOptional()
  @IsString()
  procurementAuthority?: string;

  @IsOptional()
  @IsString()
  bidClosingDate?: string;

  @IsOptional()
  @IsString()
  prescribedForm?: string;

  @IsOptional()
  @IsString()
  beneficiaryTin?: string;

  @IsOptional()
  @IsString()
  beneficiaryContactEmail?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  tenderValue?: number;

  @IsOptional()
  @IsString()
  effectiveDate?: string;

  @IsOptional()
  @IsString()
  expiryDate?: string;

  @IsOptional()
  @IsString()
  purpose?: string;

  @IsOptional()
  @IsString()
  branch?: string;

  @IsOptional()
  @IsNumber()
  expectedVersion?: number;
}

export class WorkflowActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  checklist?: Record<string, boolean>;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  issuerDecisionReference?: string;

  @IsOptional()
  @IsNumber()
  expectedVersion?: number;
}

export class AssignApplicationDto {
  @IsString()
  assigneeUserId!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class WithdrawApplicationDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;
}

export class RespondInfoDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  response?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  message?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

export class IssuanceConfirmationDto {
  @IsString()
  @MinLength(1)
  applicationId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  issuerInstrumentRef!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  confirmationId!: string;

  @IsOptional()
  @IsIn(["INTEGRATION_API", "SANDBOX_ADAPTER", "AUTHORIZED_MANUAL_EXCEPTION"])
  sourceChannel?: "INTEGRATION_API" | "SANDBOX_ADAPTER" | "AUTHORIZED_MANUAL_EXCEPTION";

  @IsOptional()
  @IsString()
  productCode?: string;

  @IsOptional()
  @IsString()
  applicantName?: string;

  @IsOptional()
  @IsString()
  beneficiaryName?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @IsString()
  effectiveDate!: string;

  @IsString()
  expiryDate!: string;

  @IsOptional()
  @IsString()
  signedDocumentId?: string;

  @IsOptional()
  @IsString()
  signedArtifactRef?: string;

  @IsString()
  @MinLength(64)
  @MaxLength(64)
  documentDigest!: string;

  @IsOptional()
  signatureEvidence?: {
    algorithm?: string;
    signerIdentity?: string;
    certificateThumbprint?: string;
    signatureValid?: boolean;
    signedAt?: string;
  };

  @IsOptional()
  @IsString()
  issuerEventAt?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class AcknowledgeReceiptDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class AcceptTermsDto {
  @IsBoolean()
  accepted!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class TransitionApplicationDto {
  @IsIn([
    "DRAFT",
    "SUBMITTED",
    "UNDER_REVIEW",
    "MORE_INFORMATION_REQUIRED",
    "PENDING_CHECKER",
    "PENDING_APPROVER",
    "APPROVED",
    "PENDING_SIGNATURE",
    "REJECTED",
    "WITHDRAWN",
  ])
  targetStatus!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  issuerDecisionReference?: string;
}

export class CollateralDto {
  @IsString()
  collateralType!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  requiredAmount!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  confirmedAmount!: number;

  @IsIn(["PENDING", "REQUESTED", "RESERVED", "PARTIALLY_RESERVED", "FULLY_RESERVED", "RELEASED"])
  status!: string;

  @IsOptional()
  @IsString()
  bankReference?: string;
}

export class IssueGuaranteeDto {
  @IsString()
  @MinLength(1)
  applicationId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  issuerGuaranteeNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  issuerConfirmationReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  documentDigest?: string;

  @IsOptional()
  @IsString()
  effectiveDate?: string;

  @IsOptional()
  @IsString()
  expiryDate?: string;

  @IsOptional()
  @IsString()
  signedDocumentId?: string;

  @IsOptional()
  signatureEvidence?: {
    algorithm?: string;
    signerIdentity?: string;
    certificateThumbprint?: string;
    signatureValid?: boolean;
    signedAt?: string;
  };
}

export class CreateClaimDto {
  @IsOptional()
  @IsString()
  guaranteeId?: string;

  @IsOptional()
  @IsString()
  guaranteeReference?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1, { message: "Enter a claim amount greater than zero." })
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @IsOptional()
  @IsBoolean()
  partial?: boolean;

  @IsString()
  @MinLength(5, { message: "Enter a reason for the claim." })
  @MaxLength(1000)
  reason!: string;
}

export class UpdateClaimStatusDto {
  @IsIn([
    "SUBMITTED",
    "UNDER_REVIEW",
    "DOCUMENT_VERIFICATION",
    "APPROVED",
    "PARTIALLY_APPROVED",
    "PAYMENT_PENDING",
    "SETTLED",
    "REJECTED",
  ])
  status!: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  approvedAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ClaimSettlementDto {
  @IsString()
  @MinLength(3)
  paymentReference!: string;

  @IsIn(["PENDING", "PROCESSING", "SETTLED", "FAILED", "PARTIAL"])
  paymentStatus!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsString()
  settlementDate?: string;
}

export class CreateLifecycleRequestDto {
  @IsIn(["Extension", "Amendment", "Additional guarantee", "Release"])
  requestType!: "Extension" | "Amendment" | "Additional guarantee" | "Release";

  @IsOptional()
  @IsString()
  @MaxLength(250)
  requestedValue?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  proposedAmount?: number;

  @IsOptional()
  @IsString()
  proposedExpiryDate?: string;

  @IsString()
  @MinLength(5, { message: "Provide a clear reason for this request." })
  @MaxLength(1000)
  reason!: string;
}

export class LifecycleDecisionDto {
  @IsIn(["APPROVED", "REJECTED", "RETURNED"])
  decision!: "APPROVED" | "REJECTED" | "RETURNED";

  @IsString()
  @MinLength(3)
  reason!: string;

  @IsOptional()
  @IsString()
  issuerConfirmationReference?: string;
}

export class DischargeGuaranteeDto {
  @IsIn(["RELEASE", "EXPIRY_DISCHARGE", "FULL_SETTLEMENT"])
  dischargeType!: "RELEASE" | "EXPIRY_DISCHARGE" | "FULL_SETTLEMENT";

  @IsString()
  @MinLength(5)
  reason!: string;

  @IsString()
  @MinLength(3)
  issuerConfirmationReference!: string;

  @IsOptional()
  @IsBoolean()
  collateralReleased?: boolean;
}

export class CreateDisputeDto {
  @IsString()
  @MinLength(1)
  guaranteeId!: string;

  @IsOptional()
  @IsString()
  claimId?: string;

  @IsString()
  @MinLength(2)
  disputeType!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(250)
  subject!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsIn(["LOW", "NORMAL", "HIGH", "URGENT"])
  priority?: string;
}

export class DisputeMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsIn(["PARTIES", "INTERNAL", "CONFIDENTIAL"])
  confidentiality?: string;
}

export class DisputeEvidenceDto {
  @IsOptional()
  @IsString()
  documentId?: string;

  @IsString()
  category!: string;

  @IsString()
  @MinLength(2)
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class DisputeDecisionDto {
  @IsString()
  @MinLength(2)
  decision!: string;

  @IsString()
  @MinLength(5)
  reason!: string;

  @IsOptional()
  @IsString()
  outcome?: string;

  @IsOptional()
  @IsBoolean()
  isAppeal?: boolean;

  @IsOptional()
  @IsString()
  supersedesDecisionId?: string;

  @IsOptional()
  @IsBoolean()
  isFinal?: boolean;
}

export class DisputeTransitionDto {
  @IsString()
  @MinLength(2)
  status!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsOptional()
  @IsString()
  responseDeadline?: string;
}

export class DisputeAssignmentDto {
  @IsOptional()
  @IsString()
  assignedToUserId?: string;

  @IsOptional()
  @IsEmail()
  assignedToEmail?: string;
}

export class DisputeResponseDto {
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  response!: string;

  @IsOptional()
  @IsString()
  responseDeadline?: string;

  @IsOptional()
  @IsString()
  documentId?: string;
}

export class DisputeEscalationDto {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  reason!: string;

  @IsOptional()
  @IsString()
  responseDeadline?: string;
}

export class DisputeInternalNoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  note!: string;
}

export class DisputeClosureDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}

export class DisputeCourtReferralDto {
  @IsString()
  @MinLength(2)
  @MaxLength(250)
  courtName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  courtCaseNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  caseType?: string;

  @IsOptional()
  @IsString()
  filingDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  externalReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
