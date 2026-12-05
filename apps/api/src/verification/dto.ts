import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsIn, IsOptional, Matches } from 'class-validator';
import {
  MOCK_VERIFICATION_OUTCOMES,
  REVIEW_DECISION_REASONS,
  type MockVerificationOutcome,
  type ReviewDecisionReason,
} from '@alarina/shared';

export class StartVerificationDto {
  @ApiProperty({ description: 'Explicit IDENTITY_VERIFICATION consent: must be true.' })
  @Equals(true, { message: 'Please confirm you agree to identity verification.' })
  consent: true;
}

export class ReviewQueueQueryDto {
  @ApiPropertyOptional({ enum: ['OPEN', 'DECIDED'] })
  @IsOptional()
  @IsIn(['OPEN', 'DECIDED'])
  scope?: 'OPEN' | 'DECIDED';
}

export class ReviewDecisionDto {
  @ApiProperty({ enum: Object.keys(REVIEW_DECISION_REASONS) })
  @IsIn(Object.keys(REVIEW_DECISION_REASONS))
  reason: ReviewDecisionReason;
}

/** Development only. */
export class SimulateVerificationDto {
  @ApiProperty({ enum: MOCK_VERIFICATION_OUTCOMES })
  @IsIn(MOCK_VERIFICATION_OUTCOMES)
  outcome: MockVerificationOutcome;

  @ApiPropertyOptional({
    description: 'Fictional document number, to exercise duplicate detection.',
  })
  @IsOptional()
  @Matches(/^[A-Za-z0-9-]{4,40}$/)
  documentRef?: string;
}
