import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export const INSTITUTIONAL_ROLES = [
  "APPLICANT",
  "BENEFICIARY_OFFICER",
  "BENEFICIARY",
  "ISSUER_MAKER",
  "ISSUER_CHECKER",
  "ISSUER_APPROVER",
  "ISSUER_SIGNATORY",
  "BRANCH_MANAGER",
  "INSTITUTION_ADMIN",
] as const;

export class AdministratorContactDto {
  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  position?: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

export class CreateInstitutionDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsString()
  @MinLength(2)
  legalName!: string;

  @IsOptional()
  @IsString()
  tradingName?: string;

  @IsIn(["APPLICANT_ORGANIZATION", "BENEFICIARY", "ISSUER"])
  institutionType!: "APPLICANT_ORGANIZATION" | "BENEFICIARY" | "ISSUER";

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  tin?: string;

  @IsOptional()
  @IsString()
  licenceReference?: string;

  @IsEmail()
  contactEmail!: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsOptional()
  @IsString()
  countryCode?: string;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AdministratorContactDto)
  administrator?: AdministratorContactDto;
}

export class PlatformOnboardInstitutionDto extends CreateInstitutionDto {
  @IsOptional()
  @IsIn(["DRAFT", "PENDING_REVIEW"])
  initialStatus?: "DRAFT" | "PENDING_REVIEW";

  @IsOptional()
  @IsEmail()
  initialAdminEmail?: string;

  @IsOptional()
  @IsString()
  initialAdminName?: string;

  @IsOptional()
  @IsString()
  initialAdminPhone?: string;

  @IsOptional()
  productCodes?: string[];
}

export class UpdateInstitutionProfileDto {
  @IsOptional()
  @IsString()
  tradingName?: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  dataSharingScope?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string;
}

export class OnboardingTransitionDto {
  @IsIn([
    "DRAFT",
    "PENDING_REVIEW",
    "UNDER_REVIEW",
    "APPROVED",
    "ACTIVE",
    "REJECTED",
    "SUSPENDED",
    "INACTIVE",
  ])
  targetStatus!:
    | "DRAFT"
    | "PENDING_REVIEW"
    | "UNDER_REVIEW"
    | "APPROVED"
    | "ACTIVE"
    | "REJECTED"
    | "SUSPENDED"
    | "INACTIVE";

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  checklist?: Record<string, boolean>;
}

export class ChangeInstitutionStatusDto {
  @IsIn(["ACTIVE", "SUSPENDED", "REJECTED", "PENDING_VERIFICATION", "UNDER_REVIEW", "APPROVED", "INACTIVE"])
  status!: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  onboardingStage?: string;
}

export class ActivateProductDto {
  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @IsString()
  productCode?: string;

  @IsBoolean()
  eligible!: boolean;

  @IsBoolean()
  active!: boolean;

  @IsString()
  @MinLength(2)
  decisionReason!: string;
}

export class CreateInstitutionUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsIn(INSTITUTIONAL_ROLES)
  roleCode!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

export class InviteInstitutionUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsIn(INSTITUTIONAL_ROLES)
  roleCode!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  expiresInHours?: number;
}

export class UpdateInstitutionUserDto {
  @IsOptional()
  @IsIn(["ACTIVE", "SUSPENDED", "PENDING", "REVOKED"])
  status?: "ACTIVE" | "SUSPENDED" | "PENDING" | "REVOKED";

  @IsOptional()
  @IsIn(INSTITUTIONAL_ROLES)
  roleCode?: string;

  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

export class AssignUserRoleDto {
  @IsIn(INSTITUTIONAL_ROLES)
  roleCode!: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateBranchDto {
  @IsString()
  @MinLength(2)
  code!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  region?: string;
}

export class UpdateBranchDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsIn(["ACTIVE", "INACTIVE"])
  status?: "ACTIVE" | "INACTIVE";
}

export class AssignBranchMemberDto {
  @IsString()
  userId!: string;

  @IsOptional()
  @IsIn(["BRANCH_ADMIN", "BRANCH_MANAGER", "BRANCH_MEMBER"])
  branchRole?: "BRANCH_ADMIN" | "BRANCH_MANAGER" | "BRANCH_MEMBER";

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class CreateDelegationDto {
  @IsString()
  delegateUserId!: string;

  @IsIn(["ISSUER_MAKER", "ISSUER_CHECKER", "ISSUER_APPROVER", "ISSUER_SIGNATORY", "BRANCH_MANAGER"])
  roleCode!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxAmount?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsString()
  validFrom!: string;

  @IsString()
  validTo!: string;

  @IsString()
  @MinLength(3)
  reason!: string;
}

export class CreateApprovalMatrixDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  guaranteeType?: string;

  @IsNumber()
  @Min(0)
  minAmount!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxAmount?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  requiredStages?: string;

  @IsOptional()
  @IsBoolean()
  requireMfa?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(1)
  slaHours?: number;
}

export class CreateSlaRuleDto {
  @IsString()
  @MinLength(2)
  processType!: string;

  @IsString()
  @MinLength(2)
  stage!: string;

  @IsNumber()
  @Min(1)
  targetHours!: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  warningHours?: number;

  @IsOptional()
  @IsString()
  escalationRole?: string;
}
