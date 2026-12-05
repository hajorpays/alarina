import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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
} from '@alarina/shared';

export class SendMessageDto {
  @ApiProperty({ maxLength: MAX_MESSAGE_LENGTH })
  @IsString()
  @MinLength(1)
  // Allow a little slack for whitespace that is trimmed server-side.
  @MaxLength(MAX_MESSAGE_LENGTH + 200)
  text!: string;
}

export class CreateReportDto {
  @ApiPropertyOptional({ description: 'The introduction (match chats). Give this or conversationId.' })
  @ValidateIf((o: CreateReportDto) => !o.conversationId)
  @IsUUID()
  introductionId?: string;

  @ApiPropertyOptional({ description: 'A friend chat (ADR 0036). Give this or introductionId.' })
  @ValidateIf((o: CreateReportDto) => !o.introductionId)
  @IsUUID()
  conversationId?: string;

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
