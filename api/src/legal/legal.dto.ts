import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export class CreateLegalHoldDto {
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
  judicialCaseId?: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  reason!: string;

  @IsOptional()
  @IsIn([
    "COURT_ORDER",
    "REGULATOR_DIRECTION",
    "LAW_ENFORCEMENT",
    "INTERNAL_LEGAL",
    "OTHER",
  ])
  holdType?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(250)
  requestingAuthority!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  authorityReference?: string;

  @IsString()
  effectiveDate!: string;

  @IsOptional()
  @IsString()
  reviewDate?: string;

  @IsOptional()
  @IsString()
  expiryDate?: string;

  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

export class LegalHoldDecisionDto {
  @IsIn(["APPROVE", "REJECT"])
  decision!: "APPROVE" | "REJECT";

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}

export class LegalHoldReviewDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  notes!: string;

  @IsOptional()
  @IsString()
  nextReviewDate?: string;

  @IsOptional()
  @IsIn(["MAINTAIN", "REQUEST_RELEASE"])
  outcome?: "MAINTAIN" | "REQUEST_RELEASE";

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  releaseReason?: string;
}

export class LegalHoldReleaseRequestDto {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  reason!: string;
}

export class LegalHoldReleaseDecisionDto {
  @IsIn(["APPROVE", "REJECT"])
  decision!: "APPROVE" | "REJECT";

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}

export class CreateJudicialCaseDto {
  @IsString()
  guaranteeId!: string;

  @IsOptional()
  @IsString()
  claimId?: string;

  @IsOptional()
  @IsString()
  disputeId?: string;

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

export class UpdateJudicialCaseDto {
  @IsOptional()
  @IsIn(["REFERRED", "ACKNOWLEDGED", "CLOSED"])
  status?: string;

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
}

export class VoidEvidenceDto {
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}

export class UpdateEvidenceLinksDto {
  @IsOptional()
  @IsString()
  legalHoldId?: string;

  @IsOptional()
  @IsString()
  judicialCaseId?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  retentionUntil?: string;
}
