import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserRole } from '@fulfillio/contracts';

export class CreateStaffBodyDto {
  @IsString()
  @IsNotEmpty({ message: 'Staff full name is required' })
  @MaxLength(160)
  name: string;

  @IsEmail({}, { message: 'Valid staff email is required' })
  @MaxLength(200)
  email: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  @MaxLength(128)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  staffCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MinLength(4, { message: 'Worker PIN must be at least 4 characters' })
  @MaxLength(20)
  workerPin?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  designation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  shift?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  assignedStation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  assignedZone?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assignedBins?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateStaffBodyDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  staffCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  workerPin?: string | null;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  designation?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  department?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  shift?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  assignedStation?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  assignedZone?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assignedBins?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  password?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class ToggleStaffStatusDto {
  @IsBoolean({ message: 'isActive must be a boolean' })
  isActive: boolean;
}
