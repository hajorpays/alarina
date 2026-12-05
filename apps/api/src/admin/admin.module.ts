import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { MatchingAdminController } from './matching-admin.controller';

@Module({ controllers: [AdminController, MatchingAdminController] })
export class AdminModule {}
