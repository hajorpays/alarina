import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, Matches } from 'class-validator';
import { PLUS_PLANS, type PlusCheckoutRequest, type PlusPlan } from '@alarina/shared';
import { REFERENCE_PATTERN } from './payment-provider';

export class PlusCheckoutDto implements PlusCheckoutRequest {
  @ApiProperty({ enum: PLUS_PLANS })
  @IsIn(PLUS_PLANS)
  plan!: PlusPlan;
}

export class PlusVerifyDto {
  @ApiProperty({ example: 'plus_0123456789abcdef01234567' })
  @IsString()
  @Matches(REFERENCE_PATTERN)
  reference!: string;
}
