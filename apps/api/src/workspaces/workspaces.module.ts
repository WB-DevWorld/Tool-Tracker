import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/index.js';

import { OverviewService } from './overview.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesService } from './workspaces.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [
    WorkspacesController,
    SubscriptionsController,
    PaymentsController,
  ],
  providers: [
    WorkspacesService,
    SubscriptionsService,
    PaymentsService,
    OverviewService,
  ],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
