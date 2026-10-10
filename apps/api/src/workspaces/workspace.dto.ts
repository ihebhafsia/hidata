import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  IsEmail,
  IsIn,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateWorkspaceDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  public name!: string;
}

export class InviteMemberDto {
  @Transform(trim)
  @IsEmail()
  @MaxLength(320)
  public email!: string;

  @IsIn(['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'])
  public role!: 'OWNER' | 'ADMIN' | 'ANALYST' | 'VIEWER';
}

export class ChangeMemberRoleDto {
  @IsIn(['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'])
  public role!: 'OWNER' | 'ADMIN' | 'ANALYST' | 'VIEWER';
}

export class UpdateWorkspaceDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  public name!: string;
}

export class AcceptInvitationDto {
  @IsString()
  @MinLength(40)
  @MaxLength(200)
  public token!: string;
}

export class CreateProjectDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  public name!: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  public description?: string;
}

export class ProjectListQueryDto {
  @IsOptional()
  @IsUUID()
  public cursor?: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  public limit = 50;
}
