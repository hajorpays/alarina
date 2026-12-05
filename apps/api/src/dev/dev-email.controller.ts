import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators';
import { MockEmailProvider } from '../email/mock-email.provider';

/**
 * DEVELOPMENT ONLY. Registered solely when NODE_ENV is development/test AND the mock email
 * provider is active (see AppModule). Shows what the mock "sent", text part only.
 */
@ApiTags('dev')
@Public()
@Controller('dev')
export class DevEmailController {
  constructor(private readonly email: MockEmailProvider) {}

  @Get('email-outbox')
  outbox() {
    return {
      notice: 'Development mock — no real email was sent.',
      messages: this.email
        .list()
        .slice(0, 10)
        .map(({ id, to, subject, text, sentAt }) => ({ id, to, subject, text, sentAt })),
    };
  }
}
