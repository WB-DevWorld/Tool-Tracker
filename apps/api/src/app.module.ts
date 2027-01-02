import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { AuthModule } from '@thallesp/nestjs-better-auth';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { BrowserErrorsController } from './browser-errors.controller.js';
import { CleanUpService } from './clean-up.service.js';
import { ErrorFilter } from './errors/index.js';

import { AccountsModule } from './accounts/index.js';
import { auth } from './auth/auth.js';
import { ApiErrorFilter } from './auth/api-error.filter.js';
import { SessionController } from './auth/session.controller.js';

import { HealthController } from './health/health.controller.js';
import { ReadyController } from './health/ready.controller.js';

import { ToolsModule } from './tools/index.js';

import { PrismaModule } from './prisma/index.js';
import { CollectionsModule } from './collections/collections.module.js';
import { LinksModule } from './links/links.module.js';
import { LinksController } from './links/links.controller.js';
import { WorkspacesModule } from './workspaces/index.js';
import { ai } from './ai.js';
import { mail } from './mail.js';

@Module({
  imports: [
    PrismaModule,
    mail,
    ai,
    AuthModule.forRoot({
      auth,
    }),
    ToolsModule,
    CollectionsModule,
    LinksModule,
    WorkspacesModule,
    AccountsModule,
  ],
  controllers: [
    AppController,
    HealthController,
    ReadyController,
    SessionController,
    BrowserErrorsController,
    // Compose the public module services here without circular module imports.
    LinksController,
  ],
  providers: [
    AppService,
    CleanUpService,
    // The one for everything comes first; Nest asks the later ones before it.
    { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_FILTER, useClass: ApiErrorFilter },
  ],
})
export class AppModule {}
