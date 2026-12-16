import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  ACQUAINTANCE_DURATIONS,
  INVITATION_CHANNELS,
  NOMINEE_RELATIONSHIPS,
  type AcquaintanceDuration,
  type InvitationChannel,
  type NomineeRelationship,
} from '@alarina/shared';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/[ \t]+/g, ' ') : value;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export class CreateNominationDto {
  @ApiProperty({ example: 'Tolu', description: "Friend's first or preferred name" })
  @Transform(trim)
  @IsString()
  @Matches(/^\p{L}[\p{L}\p{M}' .-]{0,39}$/u, { message: 'Enter a first name (up to 40 letters)' })
  nomineeName: string;

  @ApiPropertyOptional({
    example: '0803 123 4567',
    description: 'Required for WHATSAPP_LINK and SMS',
  })
  @ValidateIf((o: CreateNominationDto) => o.channel === 'WHATSAPP_LINK' || o.channel === 'SMS')
  @IsString()
  @Length(7, 25)
  phone?: string;

  @ApiPropertyOptional({ example: 'tolu@example.com', description: 'Required for EMAIL' })
  @ValidateIf((o: CreateNominationDto) => o.channel === 'EMAIL')
  @IsString()
  @MaxLength(254)
  email?: string;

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

  @ApiProperty({ enum: INVITATION_CHANNELS, default: 'WHATSAPP_LINK' })
  @IsIn(INVITATION_CHANNELS)
  channel: InvitationChannel;

  @ApiPropertyOptional({
    default: false,
    description:
      'Do not show your name to your friend (EMAIL and SMS only). MyAlárinà still records who sent it.',
  })
  @IsOptional()
  @IsBoolean()
  hideMyName?: boolean;
}

export class InvitationTokenDto {
  @ApiProperty()
  @Matches(TOKEN, { message: 'Invalid invitation link' })
  token: string;
}

export class AcceptCodeDto extends InvitationTokenDto {
  @ApiPropertyOptional({ description: 'For a shared link (LINK): the email you sign up with (ADR 0045).' })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;
}

export class AcceptInvitationDto extends InvitationTokenDto {
  @ApiPropertyOptional({ description: 'For a shared link (LINK): the email the code went to.' })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmAdult?: boolean;

  @ApiPropertyOptional({ description: 'Let the nominator know you joined (default false)' })
  @IsOptional()
  @IsBoolean()
  letNominatorKnow?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}

export class DeclineInvitationDto extends InvitationTokenDto {
  @ApiPropertyOptional({ description: 'Never send MyAlárinà invitations to this number again' })
  @IsOptional()
  @IsBoolean()
  doNotContactAgain?: boolean;
}
