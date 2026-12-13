import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { TrendsController } from './trends.controller';
import { TrendsService } from './trends.service';

@Module({ controllers: [AnalyticsController, TrendsController], providers: [AnalyticsService, TrendsService] })
export class AnalyticsModule {}
