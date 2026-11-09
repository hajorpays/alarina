import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class RequestOtpDto {
  @ApiProperty({
    example: '0803 123 4567',
    description: 'Nigerian mobile number, any common format',
  })
  @IsString()
  @Length(7, 25)
  phone: string;
}

export class VerifyOtpDto {
  @ApiProperty({ example: '0803 123 4567' })
  @IsString()
  @Length(7, 25)
  phone: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code: string;

  @ApiPropertyOptional({ description: 'Agreement to the current Terms and Privacy Notice' })
  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;

  @ApiPropertyOptional({ description: 'Self-declaration of being 18 or older (ADR 0007)' })
  @IsOptional()
  @IsBoolean()
  confirmAdult?: boolean;

  @ApiPropertyOptional({ example: 'Chrome on Android' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}
