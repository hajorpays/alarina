import { Global, Module } from '@nestjs/common';
import { DatePlansController } from './date-plans.controller';
import { DatePlansService } from './date-plans.service';

/** Safe First Date (ADR 0078). Global so photos and the workers can ask it. */
@Global()
@Module({
  controllers: [DatePlansController],
  providers: [DatePlansService],
  exports: [DatePlansService],
})
export class DatePlansModule {}
