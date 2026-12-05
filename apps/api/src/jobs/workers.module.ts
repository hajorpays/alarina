import { Module } from '@nestjs/common';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { NominationsModule } from '../nominations/nominations.module';
import { WorkersService } from './workers.service';

@Module({ imports: [NominationsModule, MaintenanceModule], providers: [WorkersService] })
export class WorkersModule {}
