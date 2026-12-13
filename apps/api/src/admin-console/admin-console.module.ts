import { Module } from '@nestjs/common';
import { SafetyModule } from '../safety/safety.module';
import { AdminCirclesController, AdminListsController, AdminMembersController } from './admin-console.controller';
import { AdminCirclesService } from './circles.service';
import { AdminListsService } from './lists.service';
import { AdminMembersService } from './members.service';

/**
 * Staff routes for the separate web admin dashboard (ADR 0062): member lookup, suspend/restore,
 * circles overview and operations lists. Trends and the activity heatmap live with analytics.
 */
@Module({
  imports: [SafetyModule],
  controllers: [AdminMembersController, AdminCirclesController, AdminListsController],
  providers: [AdminMembersService, AdminCirclesService, AdminListsService],
})
export class AdminConsoleModule {}
