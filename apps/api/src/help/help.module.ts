import { Global, Module } from '@nestjs/common';
import { HelpAdminController, HelpController } from './help.controller';
import { HelpService } from './help.service';

/** Help and complaints to the MyAlárinà team (ADR 0053). Global so maintenance can sweep it. */
@Global()
@Module({
  controllers: [HelpController, HelpAdminController],
  providers: [HelpService],
  exports: [HelpService],
})
export class HelpModule {}
