import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  ACCESS_PURPOSE_KEYS,
  MAX_MESSAGE_LENGTH,
  MAX_PRIVACY_DETAILS,
  MAX_REPORT_DETAILS,
  REPORT_CATEGORY_KEYS,
  SAFETY_ACTION_KEYS,
  SAFETY_REASON_KEYS,
  SUBJECT_REF_LENGTH,
  WITHDRAWABLE_CONSENTS,
  type AccessPurpose,
  type ReportCategory,
  type SafetyAction,
  type SafetyReasonCode,
  type WithdrawableConsent,
  DISAPPEAR_OPTIONS,
  MESSAGE_REACTIONS,
  MUTE_OPTIONS,
  STICKER_KEYS,
  type MuteOption,
} from '@alarina/shared';

export class SendMessageDto {
  @ApiProperty({ maxLength: MAX_MESSAGE_LENGTH })
  @IsString()
  @MinLength(1)
  // Allow a little slack for whitespace that is trimmed server-side.
  @MaxLength(MAX_MESSAGE_LENGTH + 200)
  text!: string;

  @ApiPropertyOptional({ description: 'The message this answers (ADR 0052).' })
  @IsOptional()
  @IsUUID()
  replyToId?: string;
}

/** Several messages or chats at once (select, then act). */
export class MessageIdsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  ids!: string[];
}

export class DeleteMessagesDto extends MessageIdsDto {
  @ApiProperty({ description: 'Delete for everyone (your own, recent messages) or just for you.' })
  @IsBoolean()
  forEveryone!: boolean;
}

export class StarMessagesDto extends MessageIdsDto {
  @ApiProperty()
  @IsBoolean()
  starred!: boolean;
}

export class ReactionDto {
  @ApiProperty({ nullable: true, enum: MESSAGE_REACTIONS })
  @ValidateIf((o: ReactionDto) => o.emoji !== null)
  @IsIn(MESSAGE_REACTIONS)
  emoji!: string | null;
}

export class TimerDto {
  @ApiProperty({ enum: DISAPPEAR_OPTIONS })
  @IsIn(DISAPPEAR_OPTIONS)
  seconds!: number;
}

export class ConversationPrefsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  favourite?: boolean;

  @ApiPropertyOptional({ enum: [...Object.keys(MUTE_OPTIONS), 'OFF'], description: 'Mute notifications (ADR 0057).' })
  @IsOptional()
  @IsIn([...Object.keys(MUTE_OPTIONS), 'OFF'])
  mute?: MuteOption;

  @ApiPropertyOptional({ description: 'Chat list swipe (ADR 0068): true marks it read, false marks it unread.' })
  @IsOptional()
  @IsBoolean()
  read?: boolean;
}

/** ADR 0057: change a sent text within a few minutes. */
export class EditMessageDto {
  @ApiProperty({ maxLength: MAX_MESSAGE_LENGTH })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_MESSAGE_LENGTH + 200)
  text!: string;
}

/** Match and circle chats: your yes to photos and videos. */
export class PhotosDto {
  @ApiProperty()
  @IsBoolean()
  allow!: boolean;
}

/** ADR 0057: one of our own stickers. */
export class StickerDto {
  @ApiProperty({ enum: STICKER_KEYS })
  @IsIn(STICKER_KEYS)
  sticker!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  replyToId?: string;
}

export class MediaQueryDto {
  @ApiProperty({ enum: ['PHOTO', 'VIDEO', 'VOICE'] })
  @IsIn(['PHOTO', 'VIDEO', 'VOICE'])
  kind!: 'PHOTO' | 'VIDEO' | 'VOICE';

  @ApiPropertyOptional({ description: 'true sends a photo or video as view once (ADR 0067); otherwise it stays in the chat.' })
  @IsOptional()
  @IsIn(['true', 'false'])
  viewOnce?: 'true' | 'false';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  replyTo?: string;
}

export class CreateReportDto {
  @ApiPropertyOptional({ description: 'The introduction (match chats). Give one of introductionId, conversationId or userId.' })
  @ValidateIf((o: CreateReportDto) => !o.conversationId && !o.userId)
  @IsUUID()
  introductionId?: string;

  @ApiPropertyOptional({ description: 'A friend or circle chat (ADR 0036, 0053).' })
  @ValidateIf((o: CreateReportDto) => !o.introductionId && !o.userId)
  @IsUUID()
  conversationId?: string;

  @ApiPropertyOptional({ description: 'A person you know here: a friend, a fellow member or your coordinator (ADR 0053).' })
  @ValidateIf((o: CreateReportDto) => !o.introductionId && !o.conversationId)
  @IsUUID()
  userId?: string;

  @ApiProperty({ enum: REPORT_CATEGORY_KEYS })
  @IsIn(REPORT_CATEGORY_KEYS)
  category!: ReportCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REPORT_DETAILS)
  details?: string;

  @ApiPropertyOptional({
    description: 'Also block them (closes the introduction and conversation).',
  })
  @IsOptional()
  @IsBoolean()
  block?: boolean;

  @ApiPropertyOptional({ description: 'A specific message being reported (e.g. a photo); its media is copied as evidence.' })
  @IsOptional()
  @IsUUID()
  messageId?: string;
}

export class OpenCaseDto {
  @ApiProperty({ enum: ACCESS_PURPOSE_KEYS })
  @IsIn(ACCESS_PURPOSE_KEYS)
  purpose!: AccessPurpose;
}

export class ResolveCaseDto {
  @ApiProperty({ enum: SAFETY_ACTION_KEYS })
  @IsIn(SAFETY_ACTION_KEYS)
  action!: SafetyAction;

  @ApiProperty({ enum: SAFETY_REASON_KEYS })
  @IsIn(SAFETY_REASON_KEYS)
  reasonCode!: SafetyReasonCode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ReinstateDto {
  @ApiProperty()
  @Matches(new RegExp(`^[0-9a-f]{${SUBJECT_REF_LENGTH}}$`))
  subjectRef!: string;

  @ApiProperty({ enum: SAFETY_REASON_KEYS })
  @IsIn(SAFETY_REASON_KEYS)
  reasonCode!: SafetyReasonCode;
}

export class LegalHoldDto {
  @ApiProperty()
  @IsBoolean()
  hold!: boolean;
}

export class PrivacyRequestDto {
  @ApiProperty({ enum: ['CORRECTION', 'OBJECTION'] })
  @IsIn(['CORRECTION', 'OBJECTION'])
  type!: 'CORRECTION' | 'OBJECTION';

  @ApiProperty()
  @IsString()
  @Length(5, MAX_PRIVACY_DETAILS)
  details!: string;
}

export class WithdrawConsentDto {
  @ApiProperty({ enum: WITHDRAWABLE_CONSENTS })
  @IsIn(WITHDRAWABLE_CONSENTS)
  type!: WithdrawableConsent;
}

export class DeleteAccountDto {
  @ApiProperty()
  @IsString()
  @MaxLength(40)
  confirmation!: string;
}

export class UpdatePrivacyRequestDto {
  @ApiProperty({ enum: ['IN_PROGRESS', 'COMPLETED', 'REJECTED'] })
  @IsIn(['IN_PROGRESS', 'COMPLETED', 'REJECTED'])
  status!: 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(MAX_PRIVACY_DETAILS)
  response?: string;
}
