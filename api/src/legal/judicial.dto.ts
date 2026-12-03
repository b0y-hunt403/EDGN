import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

export const JUDICIAL_CASE_STATUSES = [
  "REFERRED",
  "REFERRAL_PREPARED",
  "REFERRAL_SENT",
  "ACKNOWLEDGED",
  "COURT_ACCEPTED",
  "CASE_LINKED",
  "JUDICIAL_REVIEW",
  "INFORMATION_REQUESTED",
  "HEARINGS",
  "DECISION_ISSUED",
  "DECISION_AUTHENTICATED",
  "INSTRUCTION_ISSUED",
  "BANK_ACKNOWLEDGED",
  "EXECUTION_IN_PROGRESS",
  "APPEALED",
  "CLOSED",
  "REFERRAL_REJECTED",
] as const;

export const JUDICIAL_OPERATIONAL_ACTIONS = [
  "NONE",
  "MAINTAIN_LEGAL_HOLD",
  "RELEASE_LEGAL_HOLD",
  "INSTRUCT_BANK",
  "SUSPEND_GUARANTEE",
  "CLOSE_CASE",
] as const;

export class CreateJudicialReferralDto {
  @IsString()
  guaranteeId!: string;

  @IsOptional()
  @IsString()
  claimId?: string;

  @IsOptional()
  @IsString()
  disputeId?: string;

  @IsOptional()
  @IsString()
  courtInstitutionId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(250)
  courtName?: string;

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

  @IsOptional()
  @IsString()
  @MaxLength(40)
  confidentiality?: string;

  @IsOptional()
  @IsBoolean()
  createLegalHold?: boolean;
}

export class AcceptJudicialCaseDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  courtCaseNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  filingDate?: string;
}

export class LinkCourtCaseDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  courtCaseNumber!: string;

  @IsOptional()
  @IsString()
  filingDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateJudicialCaseDto {
  @IsOptional()
  @IsIn(JUDICIAL_CASE_STATUSES)
  status?: (typeof JUDICIAL_CASE_STATUSES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  courtCaseNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  externalReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

export class AssignJudicialCaseDto {
  @IsOptional()
  @IsString()
  assignedJudgeUserId?: string;

  @IsOptional()
  @IsString()
  courtClerkUserId?: string;
}

export class CreateHearingDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  hearingType?: string;

  @IsString()
  scheduledAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  location?: string;

  @IsOptional()
  @IsString()
  judgeUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateHearingDto {
  @IsOptional()
  @IsIn(["SCHEDULED", "HELD", "ADJOURNED", "CANCELLED"])
  status?: "SCHEDULED" | "HELD" | "ADJOURNED" | "CANCELLED";

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  outcome?: string;

  @IsOptional()
  @IsString()
  nextHearingAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class CreateInformationRequestDto {
  @IsOptional()
  @IsIn(["COURT_TO_PARTY", "PARTY_TO_COURT"])
  direction?: "COURT_TO_PARTY" | "PARTY_TO_COURT";

  @IsString()
  @MinLength(2)
  @MaxLength(250)
  subject!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  body!: string;

  @IsOptional()
  @IsString()
  dueDate?: string;
}

export class RespondInformationRequestDto {
  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  response!: string;
}

export class RecordJudicialDecisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  externalDecisionRef?: string;

  @IsOptional()
  @IsIn(["ORDER", "JUDGMENT", "RULING", "DIRECTION"])
  decisionType?: "ORDER" | "JUDGMENT" | "RULING" | "DIRECTION";

  @IsString()
  @MinLength(2)
  @MaxLength(250)
  title!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  summary!: string;

  @IsOptional()
  @IsString()
  @MaxLength(12000)
  fullText?: string;

  @IsString()
  issuedDate!: string;

  @IsOptional()
  @IsString()
  documentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  documentHash?: string;

  @IsOptional()
  @IsIn(JUDICIAL_OPERATIONAL_ACTIONS)
  operationalAction?: (typeof JUDICIAL_OPERATIONAL_ACTIONS)[number];

  @IsOptional()
  @IsBoolean()
  isFinal?: boolean;

  @IsOptional()
  @IsBoolean()
  appealable?: boolean;

  @IsOptional()
  @IsString()
  appealDeadline?: string;
}

export class AuthenticateJudicialDecisionDto {
  @IsIn(["AUTHENTICATE", "REJECT", "INDETERMINATE"])
  decision!: "AUTHENTICATE" | "REJECT" | "INDETERMINATE";

  @IsOptional()
  @IsIn(["MANUAL_SIGNED_ORDER", "COURT_API_SIGNATURE", "COURT_REGISTRY_VERIFICATION"])
  authenticationMethod?: "MANUAL_SIGNED_ORDER" | "COURT_API_SIGNATURE" | "COURT_REGISTRY_VERIFICATION";

  @IsOptional()
  @IsString()
  @MaxLength(300)
  evidenceReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  documentHash?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class AuthorizeJudicialActionDto {
  @IsIn(JUDICIAL_OPERATIONAL_ACTIONS)
  operationalAction!: (typeof JUDICIAL_OPERATIONAL_ACTIONS)[number];

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}

export class CreateJudicialInstructionDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  instructionType!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(4000)
  instructionText!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(250)
  issuingAuthority!: string;
}

export class AcknowledgeJudicialInstructionDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class ExecuteJudicialInstructionDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  executionReference?: string;
}

export class RejectJudicialInstructionDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}

export class FileAppealDto {
  @IsString()
  decisionId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(250)
  filedByParty!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  appealReference?: string;

  @IsOptional()
  @IsString()
  filedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class DecideAppealDto {
  @IsIn(["DECIDED", "DISMISSED", "WITHDRAWN"])
  status!: "DECIDED" | "DISMISSED" | "WITHDRAWN";

  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  outcome!: string;

  @IsOptional()
  @IsString()
  decidedDate?: string;
}

export class CloseJudicialCaseDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}

export class UpsertCourtProfileDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  courtCode!: string;

  @IsIn(["FEDERAL_SUPREME", "FEDERAL_HIGH", "FEDERAL_FIRST_INSTANCE", "REGIONAL", "OTHER"])
  courtLevel!: "FEDERAL_SUPREME" | "FEDERAL_HIGH" | "FEDERAL_FIRST_INSTANCE" | "REGIONAL" | "OTHER";

  @IsOptional()
  @IsString()
  @MaxLength(200)
  jurisdiction?: string;

  @IsOptional()
  @IsIn(["MANUAL", "SANDBOX", "PRODUCTION"])
  integrationMode?: "MANUAL" | "SANDBOX" | "PRODUCTION";

  @IsOptional()
  @IsString()
  @MaxLength(254)
  contactEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  dataSharingAgreementRef?: string;

  @IsOptional()
  @IsIn(["ACTIVE", "SUSPENDED", "CLOSED"])
  status?: "ACTIVE" | "SUSPENDED" | "CLOSED";
}

export class JudicialCaseListQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  courtInstitutionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1)
  page?: string;

  @IsOptional()
  @IsString()
  size?: string;
}

export class JudicialEscalationRequestDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  priority?: number;
}
