import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/app-error';

/**
 * Thrown wherever a phone number would need an SMS while SMS is switched off (ADR 0024).
 * The app hides these options, so this is only reached by stale pages or direct API calls.
 */
export const SMS_UNAVAILABLE = () =>
  new AppError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'SMS_UNAVAILABLE',
    'Text messages aren’t available yet. Please use an email address instead.',
  );
