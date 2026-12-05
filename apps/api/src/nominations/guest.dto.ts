import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import {
  ACQUAINTANCE_DURATIONS,
  NOMINEE_RELATIONSHIPS,
  type AcquaintanceDuration,
  type NomineeRelationship,
} from '@alarina/shared';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/[ \t]+/g, ' ') : value;
const NAME = /^\p{L}[\p{L}\p{M}' .-]{0,39}$/u;

/** Step 1: a guest matchmaker asks for a code to confirm their own email (ADR 0030). */
export class GuestCodeDto {
  @ApiProperty({ example: 'funke@example.com' })
  @IsString()
  @MaxLength(254)
  email: string;
}

/** Step 2: the confirmed guest's nomination. Email invitations only. */
export class CreateGuestNominationDto extends GuestCodeDto {
  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code: string;

  @ApiProperty({ example: 'Funke', description: "The guest's own first name" })
  @Transform(trim)
  @IsString()
  @Matches(NAME, { message: 'Enter your first name (up to 40 letters)' })
  nominatorName: string;

  @ApiProperty({ example: 'Tolu' })
  @Transform(trim)
  @IsString()
  @Matches(NAME, { message: "Enter your friend's first name (up to 40 letters)" })
  nomineeName: string;

  @ApiProperty({ example: 'tolu@example.com' })
  @IsString()
  @MaxLength(254)
  nomineeEmail: string;

  @ApiProperty({ enum: Object.keys(NOMINEE_RELATIONSHIPS) })
  @IsIn(Object.keys(NOMINEE_RELATIONSHIPS))
  relationship: NomineeRelationship;

  @ApiPropertyOptional({ enum: Object.keys(ACQUAINTANCE_DURATIONS) })
  @IsOptional()
  @IsIn(Object.keys(ACQUAINTANCE_DURATIONS))
  acquaintance?: AcquaintanceDuration;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  message?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  hideMyName?: boolean;

  @ApiProperty({ description: 'Self-declaration of being 18 or older' })
  @IsBoolean()
  confirmAdult: boolean;

  @ApiProperty({ description: 'Agreement to the current Terms and Privacy Notice' })
  @IsBoolean()
  acceptTerms: boolean;
}

export class GuestManageTokenDto {
  @ApiProperty()
  @Matches(/^[A-Za-z0-9_-]{40,64}$/, { message: 'Invalid link' })
  token: string;
}
