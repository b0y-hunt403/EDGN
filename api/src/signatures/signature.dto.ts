import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export const SIGNATURE_ENTITY_TYPES = [
  "GUARANTEE",
  "DOCUMENT",
  "DECISION",
  "CLAIM",
] as const;

export class RegisterCertificateDto {
  @IsOptional()
  @IsString()
  institutionId?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsIn(["SIGNING", "AUTHENTICATION", "ENCRYPTION", "SEAL"])
  certificateType?: "SIGNING" | "AUTHENTICATION" | "ENCRYPTION" | "SEAL";

  @IsOptional()
  @IsString()
  @MaxLength(200)
  signingIdentity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  algorithm?: string;

  @IsOptional()
  @IsString()
  renewalOfCertificateId?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(400)
  subjectDn!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  serialNumber!: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  issuerDn?: string;

  @IsString()
  @MinLength(16)
  @MaxLength(64)
  fingerprintSha256!: string;

  @IsOptional()
  @IsString()
  validFrom?: string;

  @IsOptional()
  @IsString()
  validTo?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  providerName!: string;

  @IsOptional()
  @IsIn(["MANUAL", "SANDBOX", "PRODUCTION"])
  providerMode?: "MANUAL" | "SANDBOX" | "PRODUCTION";

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  certificatePem?: string;
}

export class RevokeCertificateDto {
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}

export class UpdateCertificateStatusDto {
  @IsIn(["ACTIVE", "SUSPENDED", "FAILED_VALIDATION", "PENDING_REGISTRATION"])
  status!: "ACTIVE" | "SUSPENDED" | "FAILED_VALIDATION" | "PENDING_REGISTRATION";

  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;
}

export class CreateSigningRequestDto {
  @IsIn(SIGNATURE_ENTITY_TYPES)
  entityType!: (typeof SIGNATURE_ENTITY_TYPES)[number];

  @IsString()
  entityId!: string;

  @IsOptional()
  @IsString()
  documentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  documentHash?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  signaturePurpose?: string;

  @IsOptional()
  @IsString()
  certificateId?: string;
}

export class SignRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  signerName?: string;
}

export class SubmitSignatureDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  evidenceReference!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(20000)
  signatureValue!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  signerName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  signatureFormat?: string;

  @IsOptional()
  @IsString()
  certificateId?: string;

  @IsOptional()
  @IsBoolean()
  isProduction?: boolean;
}

export class CancelSigningRequestDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;
}

export class SignatureRequestQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  entityType?: string;

  @IsOptional()
  @IsString()
  page?: string;

  @IsOptional()
  @IsString()
  size?: string;
}
