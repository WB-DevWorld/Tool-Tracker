import { Module } from '@nestjs/common';

import { CollectionsModule } from '../collections/index.js';
import { PrismaModule } from '../prisma/index.js';
import { ToolsModule } from '../tools/index.js';
import { WorkspacesModule } from '../workspaces/index.js';

import { DeletionController } from './deletion.controller.js';
import { DeletionService } from './deletion.service.js';

@Module({
  imports: [PrismaModule, ToolsModule, CollectionsModule, WorkspacesModule],
  controllers: [DeletionController],
  providers: [DeletionService],
})
export class AccountsModule {}
