import { IsIn, IsOptional } from 'class-validator';
import { LOVE_QUESTIONS } from '@alarina/shared';

const keys = <T extends object>(o: T) => Object.keys(o);

/** Love profile answers (ADR 0072): every question optional, each answer one of its options. */
export class LoveProfileDto {
  @IsOptional() @IsIn(keys(LOVE_QUESTIONS.showLove.options)) showLove?: string;
  @IsOptional() @IsIn(keys(LOVE_QUESTIONS.weekend.options)) weekend?: string;
  @IsOptional() @IsIn(keys(LOVE_QUESTIONS.texting.options)) texting?: string;
  @IsOptional() @IsIn(keys(LOVE_QUESTIONS.firstDate.options)) firstDate?: string;
  @IsOptional() @IsIn(keys(LOVE_QUESTIONS.hardest.options)) hardest?: string;
}
