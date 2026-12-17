import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/index.js';

import { OrganizeController } from './organize.controller.js';
import { OrganizeService } from './organize.service.js';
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
    OrganizeController,
  ],
  providers: [
    WorkspacesService,
    SubscriptionsService,
    PaymentsService,
    OverviewService,
    OrganizeService,
  ],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
