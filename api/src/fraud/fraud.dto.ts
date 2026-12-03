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

export const FRAUD_SEVERITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const FRAUD_ALERT_STATUSES = [
  "OPEN",
  "TRIAGED",
  "INVESTIGATING",
  "ESCALATED",
  "CONFIRMED",
  "FALSE_POSITIVE",
  "CLOSED",
] as const;

export class FraudAlertQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  severity?: string;

  @IsOptional()
  @IsString()
  ruleCode?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  assignedToMe?: string;

  @IsOptional()
  @IsString()
  page?: string;

  @IsOptional()
  @IsString()
  size?: string;
}

export class RunFraudScreeningDto {
  @IsOptional()
  @IsString()
  guaranteeId?: string;

  @IsOptional()
  @IsString()
  claimId?: string;

  @IsOptional()
  @IsBoolean()
  institutionWide?: boolean;
}

export class AssignFraudAlertDto {
  @IsOptional()
  @IsString()
  assignedToUserId?: string;
}

export class TransitionFraudAlertDto {
  @IsIn(FRAUD_ALERT_STATUSES)
  status!: (typeof FRAUD_ALERT_STATUSES)[number];

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  disposition?: string;
}

export class UpsertFraudRuleDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  category!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsIn(FRAUD_SEVERITIES)
  severity!: (typeof FRAUD_SEVERITIES)[number];

  @IsOptional()
  @IsIn(["DRAFT", "ACTIVE", "INACTIVE"])
  status?: "DRAFT" | "ACTIVE" | "INACTIVE";

  @IsOptional()
  @IsInt()
  @Min(1)
  versionNo?: number;

  @IsOptional()
  @IsString()
  effectiveFrom?: string;

  @IsOptional()
  @IsString()
  effectiveTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  changeNote?: string;
}
