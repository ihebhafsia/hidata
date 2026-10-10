import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const normalizeEmail = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class RegisterDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  public name!: string;

  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(320)
  public email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  public password!: string;
}

export class LoginDto {
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(320)
  public email!: string;

  @IsString()
  @MaxLength(128)
  public password!: string;
}

export class RefreshTokenDto {
  @IsOptional()
  @IsString()
  @MinLength(32)
  @MaxLength(512)
  public refreshToken?: string;
}

export class ForgotPasswordDto {
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(320)
  public email!: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(32)
  @MaxLength(512)
  public token!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  public password!: string;
}

export class ConfirmEmailDto {
  @IsString()
  @MinLength(32)
  @MaxLength(512)
  public token!: string;
}
