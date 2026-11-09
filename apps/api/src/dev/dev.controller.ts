import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators';
import { MockSmsProvider } from '../sms/mock-sms.provider';

/**
 * DEVELOPMENT ONLY. Registered solely when NODE_ENV is development/test AND the mock SMS
 * provider is active (see AppModule). Lets developers read codes the mock "sent" without
 * ever writing OTPs to logs.
 */
@ApiTags('dev')
@Public()
@Controller('dev')
export class DevController {
  constructor(private readonly sms: MockSmsProvider) {}

  @Get('sms-outbox')
  outbox() {
    return {
      notice: 'Development mock — no real SMS was sent.',
      messages: this.sms.list().slice(0, 10),
    };
  }
}
