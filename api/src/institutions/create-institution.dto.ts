import { Type } from "class-transformer";
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";

const SELF_SERVICE_TYPES = [
  "APPLICANT_ORGANIZATION",
  "BENEFICIARY",
  "ISSUER",
] as const;

export class AdministratorDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  position?: string;

  @IsEmail({}, { message: "Enter a valid administrator email." })
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsString()
  @MinLength(8, { message: "Password must be at least 8 characters." })
  @MaxLength(128)
  password!: string;
}

export class ChangeInstitutionStatusDto {
  @IsIn(["ACTIVE", "SUSPENDED", "REJECTED", "PENDING_VERIFICATION"], {
    message: "Unsupported institution status.",
  })
  status!: "ACTIVE" | "SUSPENDED" | "REJECTED" | "PENDING_VERIFICATION";

  @IsOptional()
  @IsString()
  @MaxLength(400)
  reason?: string;
}

export class CreateInstitutionDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(250)
  legalName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  tradingName?: string;

  @IsIn(SELF_SERVICE_TYPES, {
    message:
      "Choose Applicant, Beneficiary or Issuer. Regulator and operator access is granted by the platform, never self-assigned.",
  })
  institutionType!: (typeof SELF_SERVICE_TYPES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(80)
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  tin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  licenceReference?: string;

  @IsEmail({}, { message: "Enter a valid institutional contact email." })
  contactEmail!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  countryCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  /** Primary onboarding contact. The account is created PENDING and cannot sign in until approved. */
  @IsOptional()
  @ValidateNested()
  @Type(() => AdministratorDto)
  administrator?: AdministratorDto;
}
