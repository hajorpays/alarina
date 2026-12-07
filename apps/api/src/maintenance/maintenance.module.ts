import { Module } from '@nestjs/common';
import { CirclesModule } from '../circles/circles.module';
import { MaintenanceService } from './maintenance.service';

@Module({ imports: [CirclesModule], providers: [MaintenanceService], exports: [MaintenanceService] })
export class MaintenanceModule {}
