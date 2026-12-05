import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { MAX_INTRODUCTION_NOTE, MAX_PEOPLE_PER_ASK, type ReferralAsk } from '@alarina/shared';

/** `circle:<uuid>`, `trust:<uuid>` or `nomination:<uuid>` from GET /introduction-proposals/people. */
const REF = /^(circle|trust|nomination):[0-9a-f-]{36}$/i;

export class CreateSuggestionDto {
  @ApiProperty({ type: [String], example: ['trust:…', 'nomination:…'] })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @Matches(REF, { each: true })
  people!: string[];

  @ApiPropertyOptional({ description: 'Shown to both people.' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTRODUCTION_NOTE)
  note?: string;

  @ApiPropertyOptional({ description: 'Let each person see that you suggested it.' })
  @IsOptional()
  @IsBoolean()
  showMyName?: boolean;
}

export class CreateReferralDto {
  @ApiPropertyOptional({ description: 'Send it straight to this circle’s coordinator (one you may ask).' })
  @IsOptional()
  @IsUUID()
  circleId?: string;

  @ApiPropertyOptional({ description: 'Your Trusted Circle grant from the friend you are referring.' })
  @ValidateIf((o: CreateReferralDto) => !o.memberId)
  @IsUUID()
  trustId?: string;

  @ApiPropertyOptional({ description: 'Or: the friend, as a member of your own circle (ADR 0031).' })
  @ValidateIf((o: CreateReferralDto) => !o.trustId)
  @IsUUID()
  memberId?: string;

  @ApiPropertyOptional({ description: 'Shown only to the matchmaker you send it to.' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTRODUCTION_NOTE)
  note?: string;
}

/** Ask a circle's coordinator about one to three people, for one specific thing (ADR 0044). */
export class AskCircleDto {
  @ApiProperty()
  @IsUUID()
  circleId!: string;

  @ApiProperty({ description: '`circle:<memberId>` (your own circle) or `trust:<grantId>`; one to three.' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PEOPLE_PER_ASK)
  @ArrayUnique()
  @Matches(/^(circle|trust):[0-9a-f-]{36}$/i, { each: true })
  people!: string[];

  @ApiProperty({ enum: ['MATCH', 'PASS', 'JOIN'] })
  @IsIn(['MATCH', 'PASS', 'JOIN'])
  ask!: ReferralAsk;

  @ApiPropertyOptional({ description: 'Shown only to the coordinator.' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTRODUCTION_NOTE)
  note?: string;
}

export class ReferralTokenDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;
}

export class SuggestFromReferralDto {
  @ApiProperty()
  @Matches(REF)
  ref!: string;

  @ApiPropertyOptional({ description: 'Shown to both people.' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTRODUCTION_NOTE)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showMyName?: boolean;
}

export class ForwardReferralDto {
  @ApiPropertyOptional({ description: 'Pass it straight to this circle’s coordinator.' })
  @IsOptional()
  @IsUUID()
  circleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTRODUCTION_NOTE)
  note?: string;
}

export class HelpRequestDto {
  @ApiProperty({ description: 'The Trusted Circle member (TRUSTED_MATCHMAKER) to ask.' })
  @IsUUID()
  memberId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTRODUCTION_NOTE)
  note?: string;
}
