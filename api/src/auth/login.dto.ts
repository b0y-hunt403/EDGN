import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export class LoginDto {
  @IsOptional()
  @IsEmail({}, { message: "Enter a valid email address." })
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  identifier?: string;

  @IsString()
  @MinLength(1, { message: "Enter your password." })
  password!: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  jobTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;
}

export class ForgotPasswordDto {
  @IsString()
  @MinLength(3, { message: "Enter your registered email address or phone number." })
  @MaxLength(254)
  identifier!: string;
}
