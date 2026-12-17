import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/index.js';

import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesService } from './workspaces.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [WorkspacesController, SubscriptionsController],
  providers: [WorkspacesService, SubscriptionsService],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
