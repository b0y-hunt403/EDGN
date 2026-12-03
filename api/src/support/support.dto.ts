import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export const SUPPORT_CATEGORIES = [
  "GENERAL",
  "ACCOUNT_ACCESS",
  "ONBOARDING",
  "BRANCH",
  "INTEGRATION",
  "INCIDENT",
  "FINANCIAL",
  "TECHNICAL",
] as const;

export const SUPPORT_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;

export const SUPPORT_STATUSES = [
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "WAITING_FOR_USER",
  "ESCALATED",
  "RESOLVED",
  "CLOSED",
] as const;

export class CreateSupportTicketDto {
  @IsIn(SUPPORT_CATEGORIES)
  category!: (typeof SUPPORT_CATEGORIES)[number];

  @IsString()
  @MinLength(4)
  @MaxLength(200)
  subject!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  description!: string;

  @IsOptional()
  @IsIn(SUPPORT_PRIORITIES)
  priority?: (typeof SUPPORT_PRIORITIES)[number];
}

export class SupportTicketQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  priority?: string;

  @IsOptional()
  @IsString()
  category?: string;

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

export class AssignSupportTicketDto {
  @IsString()
  assigneeUserId!: string;
}

export class TransitionSupportTicketDto {
  @IsIn(SUPPORT_STATUSES)
  targetStatus!: (typeof SUPPORT_STATUSES)[number];

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  note!: string;
}

export class SupportCommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  detail!: string;

  @IsOptional()
  @IsIn(["PUBLIC", "INTERNAL"])
  visibility?: "PUBLIC" | "INTERNAL";
}

export class UnlockAccountSupportDto {
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;

  @IsOptional()
  @IsString()
  ticketId?: string;
}

export class SupportAccessGrantDto {
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  purpose!: string;

  @IsIn(["ACCOUNT_DIAGNOSTICS", "ONBOARDING_REVIEW", "INTEGRATION_LOGS", "BRANCH_DIAGNOSTICS"])
  scope!: "ACCOUNT_DIAGNOSTICS" | "ONBOARDING_REVIEW" | "INTEGRATION_LOGS" | "BRANCH_DIAGNOSTICS";

  @IsOptional()
  @IsString()
  institutionId?: string;

  @IsOptional()
  @IsString()
  durationMinutes?: string;
}
