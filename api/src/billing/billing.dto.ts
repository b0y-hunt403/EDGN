import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

export const TARIFF_FEE_TYPES = [
  "INSTITUTION_REGISTRATION_FEE",
  "APPLICANT_REGISTRATION_FEE",
  "PLATFORM_SERVICE_FEE",
  "GUARANTEE_PROCESSING_FEE",
  "ISSUANCE_EXCHANGE_FEE",
  "PLATFORM_COMMISSION",
  "VERIFICATION_FEE",
  "SUBSCRIPTION",
] as const;

export const TARIFF_CALCULATIONS = [
  "FLAT",
  "PERCENTAGE",
  "PERCENTAGE_WITH_MIN",
  "PERCENTAGE_WITH_MIN_MAX",
] as const;

export class CreateTariffDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  productCode?: string;

  @IsIn(TARIFF_FEE_TYPES)
  feeType!: (typeof TARIFF_FEE_TYPES)[number];

  @IsIn(TARIFF_CALCULATIONS)
  calculation!: (typeof TARIFF_CALCULATIONS)[number];

  @IsOptional()
  @IsNumber()
  @Min(0)
  ratePercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  flatAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @IsOptional()
  @IsString()
  effectiveFrom?: string;

  @IsOptional()
  @IsString()
  effectiveTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  institutionType?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  taxRatePercent?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  changeNote?: string;
}

export class TariffDecisionDto {
  @IsIn(["APPROVE", "REJECT"])
  decision!: "APPROVE" | "REJECT";

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class CreateFeeTransactionDto {
  @IsString()
  institutionId!: string;

  @IsIn(TARIFF_FEE_TYPES)
  feeType!: (typeof TARIFF_FEE_TYPES)[number];

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  taxAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @IsOptional()
  @IsString()
  guaranteeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  paymentChannel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  paymentReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateRefundDto {
  @IsOptional()
  @IsString()
  feeRecordId?: string;

  @IsOptional()
  @IsString()
  invoiceId?: string;

  @IsOptional()
  @IsString()
  settlementId?: string;

  @IsIn(["REFUND", "REVERSAL"])
  refundType!: "REFUND" | "REVERSAL";

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  evidenceRef?: string;

  @IsString()
  @MinLength(6)
  @MaxLength(160)
  idempotencyKey!: string;
}

export class RefundDecisionDto {
  @IsIn(["APPROVE", "REJECT"])
  decision!: "APPROVE" | "REJECT";

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  note!: string;
}

export class FinancialTransactionQueryDto {
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  institutionId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  page?: string;

  @IsOptional()
  @IsString()
  size?: string;
}

export class FinancialReportQueryDto {
  @IsOptional()
  @IsString()
  reportType?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  institutionId?: string;

  @IsOptional()
  @IsIn(["json", "csv"])
  format?: "json" | "csv";
}

export class FeePreviewQueryDto {
  @IsString()
  baseAmount!: string;

  @IsOptional()
  @IsString()
  feeType?: string;

  @IsOptional()
  @IsString()
  productCode?: string;

  @IsOptional()
  @IsString()
  asOf?: string;
}

export class GenerateInvoiceDto {
  @IsOptional()
  @IsString()
  institutionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(7)
  periodMonth?: string;

  @IsOptional()
  @IsString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class InvoiceQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  institutionId?: string;

  @IsOptional()
  @IsString()
  periodMonth?: string;

  @IsOptional()
  @IsString()
  page?: string;

  @IsOptional()
  @IsString()
  size?: string;
}

export class VoidInvoiceDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}

export class RecordSettlementDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(160)
  paymentReference!: string;

  @IsOptional()
  @IsIn(["BANK_TRANSFER", "CHEQUE", "CASH_DEPOSIT", "OTHER"])
  paymentMethod?: "BANK_TRANSFER" | "CHEQUE" | "CASH_DEPOSIT" | "OTHER";

  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class VerifySettlementDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class SettleSettlementDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  bankConfirmationRef?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class ReverseSettlementDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}
