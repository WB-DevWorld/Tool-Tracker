import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/index.js';

import { AttachmentsController } from './attachments.controller.js';
import { AttachmentsService } from './attachments.service.js';
import {
  CollectionsController,
  SharedCollectionsController,
} from './collections.controller.js';
import { CollectionsService } from './collections.service.js';
import { DeparturesService } from './departures.service.js';
import { DraftsController } from './drafts.controller.js';
import { DraftsService } from './drafts.service.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';
import { OrganizeController } from './organize.controller.js';
import { OrganizeService } from './organize.service.js';
import { OverviewService } from './overview.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { RecordPaymentsController } from './record-payments.controller.js';
import { RecordPaymentsService } from './record-payments.service.js';
import {
  ReminderDefaultsController,
  ReminderSettingsController,
} from './reminder-emails.controller.js';
import { ReminderEmailsService } from './reminder-emails.service.js';
import { RecordsController } from './records.controller.js';
import { RecordsService } from './records.service.js';
import { SnapshotController } from './snapshot.controller.js';
import { SnapshotService } from './snapshot.service.js';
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
    MembersController,
    RecordsController,
    RecordPaymentsController,
    CollectionsController,
    SharedCollectionsController,
    ReminderDefaultsController,
    ReminderSettingsController,
    DraftsController,
    AttachmentsController,
    SnapshotController,
  ],
  providers: [
    WorkspacesService,
    SubscriptionsService,
    PaymentsService,
    OverviewService,
    OrganizeService,
    MembersService,
    RecordsService,
    RecordPaymentsService,
    CollectionsService,
    ReminderEmailsService,
    DraftsService,
    DeparturesService,
    AttachmentsService,
    SnapshotService,
  ],
  exports: [WorkspacesService, DeparturesService],
})
export class WorkspacesModule {}
