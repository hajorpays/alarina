import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { CITY_KEYS, STATE_KEYS, type PlusSettingsUpdate } from '@alarina/shared';

export class TravelDto {
  @IsIn(STATE_KEYS)
  state!: string;

  @IsOptional()
  @IsString()
  @IsIn(CITY_KEYS)
  city?: string | null;

  @IsOptional()
  @IsBoolean()
  fromAbroad?: boolean;

  @IsInt()
  @Min(1)
  @Max(30)
  days!: number;
}

export class PlusSettingsDto implements PlusSettingsUpdate {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() privateMode?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() onlyVerifiedId?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() onlyRecommendedTwice?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() onlyVouchedInMyCircles?: boolean;

  /** Null ends Travel Mode. */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => TravelDto)
  travel?: TravelDto | null;
}
