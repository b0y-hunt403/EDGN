import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from "class-validator";
import { CASH_MARGIN_METHODS } from "./cash-margin-state";

export class VerifyBankAccountDto {
  @IsString()
  @MinLength(6)
  accountNumber!: string;

  @IsOptional()
  @IsString()
  accountHolderName?: string;

  @IsOptional()
  @IsString()
  customerTin?: string;

  @IsOptional()
  @IsString()
  bankCode?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  applicationId?: string;

  @IsOptional()
  @IsString()
  applicantInstitutionId?: string;
}

export class BalanceInquiryDto {
  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  accountNumber?: string;

  @IsOptional()
  @IsString()
  currency?: string;
}

export class CreateCashMarginDto {
  @IsOptional()
  @IsString()
  guaranteeId?: string;

  @IsOptional()
  @IsString()
  applicationId?: string;

  @IsString()
  sourceAccountId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  guaranteeAmount?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  marginPercentage?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  marginAmount?: number;

  @IsIn([
    CASH_MARGIN_METHODS.TRANSFER_TO_CASH_MARGIN_ACCOUNT,
    CASH_MARGIN_METHODS.BLOCK_IN_APPLICANT_ACCOUNT,
  ])
  method!: (typeof CASH_MARGIN_METHODS)[keyof typeof CASH_MARGIN_METHODS];

  @IsOptional()
  @IsString()
  marginAccountReference?: string;
}

export class CashMarginDecisionDto {
  @IsIn(["APPROVE", "REJECT"])
  decision!: "APPROVE" | "REJECT";

  @IsOptional()
  @IsString()
  reason?: string;
}

export class ReleaseCashMarginDto {
  @IsString()
  @MinLength(3)
  reason!: string;

  @IsOptional()
  @IsBoolean()
  beneficiaryReleaseConfirmed?: boolean;

  @IsOptional()
  @IsString()
  releaseEvidenceReference?: string;
}
