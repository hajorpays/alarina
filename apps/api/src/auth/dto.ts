import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

/** Sign in with an email (default, ADR 0023) or a Nigerian mobile number. Send exactly one. */
export class RequestOtpDto {
  @ApiPropertyOptional({ example: 'tolu@example.com', description: 'Email address' })
  @ValidateIf((o: RequestOtpDto) => o.phone === undefined)
  @IsString()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({
    example: '0803 123 4567',
    description: 'Nigerian mobile number, any common format',
  })
  @ValidateIf((o: RequestOtpDto) => o.email === undefined)
  @IsString()
  @Length(7, 25)
  phone?: string;
}

export class VerifyOtpDto extends RequestOtpDto {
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

  @ApiPropertyOptional({
    description: 'Set or reset the password (email only). At least 10 characters (ADR 0029).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  newPassword?: string;
}

export class UpdateMeDto {
  @ApiProperty({
    example: 'Adaeze',
    description: 'How friends know you. Shown on invitations you send.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @Matches(/^\p{L}[\p{L}\p{M}' .-]{0,39}$/u, {
    message: 'Name must be 1–40 letters (spaces, hyphens and apostrophes allowed)',
  })
  preferredName: string;
}

/** Email + password sign-in (ADR 0029). */
export class PasswordSignInDto {
  @ApiProperty({ example: 'tolu@example.com' })
  @IsString()
  @MaxLength(254)
  email: string;

  @ApiProperty()
  @IsString()
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ description: 'Agreement to updated Terms and Privacy Notice' })
  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmAdult?: boolean;

  @ApiPropertyOptional({ example: 'Chrome on Android' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}

/** Confirm it's you with your password, for staff actions that need a recent sign-in (ADR 0020). */
export class ReauthDto {
  @ApiProperty()
  @IsString()
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}

/** Finishes a new "Continue with Google" account once the person has consented (ADR 0029). */
export class CompleteGoogleSignInDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmAdult?: boolean;

  @ApiPropertyOptional({ example: 'Chrome on Android' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}

/** Native "Continue with Google": the sealed handoff from the return URL and the app's verifier. */
export class GoogleHandoffDto {
  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  handoff: string;

  @ApiProperty({ description: 'The secret whose SHA-256 (base64url) was sent as `challenge`.' })
  @Matches(/^[A-Za-z0-9_-]{43,128}$/, { message: 'Invalid verifier' })
  verifier: string;
}

export class CompleteNativeGoogleDto extends GoogleHandoffDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmAdult?: boolean;

  @ApiPropertyOptional({ example: 'iPhone · Alárinà app' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}

/** Sign in with Apple from the member app (ADR 0035). */
export class AppleSignInDto {
  @ApiProperty({ description: "Apple's identity token (a JWT) from the phone." })
  @IsString()
  @MaxLength(4000)
  identityToken: string;

  @ApiProperty({ description: 'The raw nonce whose SHA-256 (hex) the app sent to Apple.' })
  @Matches(/^[A-Za-z0-9_-]{32,128}$/, { message: 'Invalid nonce' })
  nonce: string;

  @ApiPropertyOptional({ example: 'iPhone · Alárinà app' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}

export class CompleteAppleSignInDto {
  @ApiProperty()
  @IsString()
  @Length(20, 128)
  pendingToken: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmAdult?: boolean;

  @ApiPropertyOptional({ example: 'iPhone · Alárinà app' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}
