import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import {
  RECOMMENDER_ABOUT_MAX,
  RECOMMENDER_ABOUT_MIN,
  RECOMMENDER_DECLINE_REASONS,
  RECOMMENDER_HEARD_FROM_MAX,
  RECOMMENDER_PAUSE_REASONS,
  type AdminRecommenderDecision,
  type RecommenderApplyRequest,
  type RecommenderDeclineReason,
  type RecommenderPauseReason,
} from '@alarina/shared';

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/g;
const clean = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(CONTROL, '').replace(/[ ]+/g, ' ').trim() : value);

export class RecommenderApplyDto implements RecommenderApplyRequest {
  @ApiProperty({ minLength: RECOMMENDER_ABOUT_MIN, maxLength: RECOMMENDER_ABOUT_MAX })
  @Transform(clean)
  @IsString()
  @MinLength(RECOMMENDER_ABOUT_MIN, { message: `Write at least ${RECOMMENDER_ABOUT_MIN} characters about you.` })
  @MaxLength(RECOMMENDER_ABOUT_MAX)
  about: string;

  @ApiPropertyOptional({ maxLength: RECOMMENDER_HEARD_FROM_MAX })
  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(RECOMMENDER_HEARD_FROM_MAX)
  heardFrom?: string;

  @ApiProperty({ enum: [true] })
  @Equals(true, { message: 'Tick the box to say you’ll only vouch for people you know.' })
  agree: true;
}

const REASONS = [...Object.keys(RECOMMENDER_DECLINE_REASONS), ...Object.keys(RECOMMENDER_PAUSE_REASONS)];

export class RecommenderDecisionDto implements AdminRecommenderDecision {
  @ApiProperty({ enum: ['APPROVE', 'DECLINE', 'PAUSE', 'RESTORE'] })
  @IsIn(['APPROVE', 'DECLINE', 'PAUSE', 'RESTORE'])
  decision: AdminRecommenderDecision['decision'];

  @ApiPropertyOptional({ enum: REASONS })
  @IsOptional()
  @IsIn(REASONS)
  reason?: RecommenderDeclineReason | RecommenderPauseReason;
}
