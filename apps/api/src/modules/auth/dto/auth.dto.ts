import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterMerchantDto {
  @IsString()
  @IsNotEmpty({ message: 'businessName is required' })
  @MaxLength(200)
  businessName: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  ownerName?: string;

  @IsEmail({}, { message: 'A valid email address is required' })
  @MaxLength(200)
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  @MaxLength(128)
  password: string;
}

export class LoginDto {
  @IsString()
  @IsNotEmpty({ message: 'Email or staff code is required' })
  @MaxLength(200)
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'Password is required' })
  @MaxLength(128)
  password: string;
}

export class WorkerPinLoginDto {
  @IsString()
  @IsNotEmpty({ message: 'operatorCode is required' })
  @MaxLength(120)
  operatorCode: string;

  @IsString()
  @MinLength(4, { message: 'Worker PIN must be at least 4 characters' })
  @MaxLength(20)
  pin: string;
}

export class GenerateApiKeyDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([30, 90, 365])
  expiresInDays?: number | null;
}

export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty({ message: 'refreshToken is required' })
  @MaxLength(4096)
  refreshToken: string;
}

export class LogoutDto {
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  refreshToken?: string;
}
