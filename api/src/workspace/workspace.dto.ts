import {
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

export const GUARANTEE_TYPES = [
  "Bid/Tender Guarantee",
  "Performance Guarantee",
  "Advance Payment Guarantee",
  "Payment Guarantee",
  "Retention Guarantee",
  "Customs Guarantee",
  "Other",
] as const;

export class CreateApplicationDto {
  @IsIn(GUARANTEE_TYPES, { message: "Choose a supported guarantee type." })
  guaranteeType!: (typeof GUARANTEE_TYPES)[number];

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
  @IsArray()
  @IsString({ each: true })
  documents?: string[];
}

export class TransitionApplicationDto {
  @IsIn([
    "SUBMITTED",
    "UNDER_REVIEW",
    "MORE_INFORMATION_REQUIRED",
    "PENDING_CHECKER",
    "PENDING_APPROVER",
    "APPROVED",
    "PENDING_SIGNATURE",
    "REJECTED",
    "ISSUED",
  ])
  targetStatus!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class IssueGuaranteeDto {
  @IsString()
  @MinLength(1)
  applicationId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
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
    "PAYMENT_PENDING",
    "SETTLED",
    "REJECTED",
  ])
  status!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateLifecycleRequestDto {
  @IsIn(["Extension", "Amendment", "Additional guarantee", "Release"])
  requestType!: "Extension" | "Amendment" | "Additional guarantee" | "Release";

  @IsOptional()
  @IsString()
  @MaxLength(250)
  requestedValue?: string;

  @IsString()
  @MinLength(5, { message: "Provide a clear reason for this request." })
  @MaxLength(1000)
  reason!: string;
}
