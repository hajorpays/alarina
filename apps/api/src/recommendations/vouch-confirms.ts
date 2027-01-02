import { applyDecorators, HttpStatus } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsOptional } from 'class-validator';
import { VOUCH_CONFIRM_KEYS } from '@alarina/shared';
import { AppError } from '../common/app-error';

/** What a vouch says (ADR 0084), as the API takes it. */
export const VouchConfirmsField = () =>
  applyDecorators(
    ApiPropertyOptional({ enum: VOUCH_CONFIRM_KEYS, isArray: true, description: 'What you personally know about them (ADR 0084). They see it before they say yes.' }),
    IsOptional(),
    IsArray(),
    ArrayUnique(),
    ArrayMaxSize(VOUCH_CONFIRM_KEYS.length),
    IsIn(VOUCH_CONFIRM_KEYS, { each: true }),
  );

export const vouchIncomplete = () =>
  new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'Only vouch for a friend you know is single and ready for something serious.');
