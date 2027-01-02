import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import {
  ACQUAINTANCE_DURATIONS,
  MAX_RECOMMENDATION_NOTE,
  NOMINEE_RELATIONSHIPS,
  type AcquaintanceDuration,
  type NomineeRelationship,
  type VouchConfirm,
} from '@alarina/shared';
import { VouchConfirmsField } from './vouch-confirms';

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F]/g;

/** Trims, collapses spaces and removes control characters (newlines kept). */
const cleanNote = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(CONTROL_CHARS, '').replace(/[ ]+/g, ' ').trim() : value;

export class CreateRecommendationDto {
  @ApiProperty({
    description: 'The id of the trusted-circle grant (from GET /trusted-by) for the person.',
  })
  @IsUUID()
  trustId: string;

  @ApiProperty({ enum: Object.keys(NOMINEE_RELATIONSHIPS) })
  @IsIn(Object.keys(NOMINEE_RELATIONSHIPS))
  relationship: NomineeRelationship;

  @ApiPropertyOptional({ enum: Object.keys(ACQUAINTANCE_DURATIONS) })
  @IsOptional()
  @IsIn(Object.keys(ACQUAINTANCE_DURATIONS))
  acquaintance?: AcquaintanceDuration;

  @ApiPropertyOptional({ maxLength: MAX_RECOMMENDATION_NOTE })
  @IsOptional()
  @Transform(cleanNote)
  @IsString()
  @MaxLength(MAX_RECOMMENDATION_NOTE)
  note?: string;

  @VouchConfirmsField()
  confirms?: VouchConfirm[];

  @ApiPropertyOptional({
    default: false,
    description:
      'Do not show your name to the person you recommend. MyAlárinà still records who wrote it.',
  })
  @IsOptional()
  @IsBoolean()
  hideMyName?: boolean;
}

/** Recommend a friend (ADR 0064). */
export class FriendRecommendationDto {
  @ApiProperty({ description: 'The friend you are recommending.' })
  @IsUUID()
  friendId: string;

  @ApiProperty({ enum: Object.keys(NOMINEE_RELATIONSHIPS) })
  @IsIn(Object.keys(NOMINEE_RELATIONSHIPS))
  relationship: NomineeRelationship;

  @ApiPropertyOptional({ enum: Object.keys(ACQUAINTANCE_DURATIONS) })
  @IsOptional()
  @IsIn(Object.keys(ACQUAINTANCE_DURATIONS))
  acquaintance?: AcquaintanceDuration;

  @ApiPropertyOptional({ maxLength: MAX_RECOMMENDATION_NOTE })
  @IsOptional()
  @Transform(cleanNote)
  @IsString()
  @MaxLength(MAX_RECOMMENDATION_NOTE)
  note?: string;

  @VouchConfirmsField()
  confirms?: VouchConfirm[];
}

export class ShareNoteDto {
  @ApiProperty({
    description: 'Show the note (never the author) to a match after you both approve.',
  })
  @IsBoolean()
  shareNote: boolean;
}

/** A recommendation from someone without an account, through the participant's link (ADR 0030). */
export class CreateGuestRecommendationDto {
  @ApiProperty({ description: "The participant's trusted-circle link token" })
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Invalid link' })
  token: string;

  @ApiProperty({ example: 'funke@example.com' })
  @IsString()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code: string;

  @ApiProperty({ example: 'Funke', description: "The guest's own first name" })
  @Transform(cleanNote)
  @IsString()
  @Matches(/^\p{L}[\p{L}\p{M}' .-]{0,39}$/u, {
    message: 'Enter your first name (up to 40 letters)',
  })
  name: string;

  @ApiProperty({ enum: Object.keys(NOMINEE_RELATIONSHIPS) })
  @IsIn(Object.keys(NOMINEE_RELATIONSHIPS))
  relationship: NomineeRelationship;

  @ApiPropertyOptional({ enum: Object.keys(ACQUAINTANCE_DURATIONS) })
  @IsOptional()
  @IsIn(Object.keys(ACQUAINTANCE_DURATIONS))
  acquaintance?: AcquaintanceDuration;

  @ApiPropertyOptional({ maxLength: MAX_RECOMMENDATION_NOTE })
  @IsOptional()
  @Transform(cleanNote)
  @IsString()
  @MaxLength(MAX_RECOMMENDATION_NOTE)
  note?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  hideMyName?: boolean;

  @ApiProperty()
  @IsBoolean()
  confirmAdult: boolean;

  @ApiProperty()
  @IsBoolean()
  acceptTerms: boolean;
}

export class GuestLinkDto {
  @ApiProperty()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Invalid link' })
  token: string;
}
