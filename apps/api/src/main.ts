import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import express from 'express';

import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';
import { refuseUnstorable } from './plain-text.js';
import { errorLog } from './errors/index.js';
import { PrismaService } from './prisma/index.js';

function loadLocalEnvironment(): void {
  const possiblePaths = [
    resolve(process.cwd(), '../../.env'),
    resolve(process.cwd(), '.env'),
  ];

  for (const filePath of possiblePaths) {
    if (existsSync(filePath)) {
      process.loadEnvFile(filePath);
      return;
    }
  }
}

async function bootstrap(): Promise<void> {
  loadLocalEnvironment();

  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
  });

  // First, so that every answer has a number and every failure is seen.
  app.use(errorLog(app.get(PrismaService)));

  for (const prefix of ['/api/v1', '/api/v2'])
    app.use(
      prefix,
      express.json({
        limit: '64kb',
      }),
      refuseUnstorable,
    );

  // As the first program in its container, the API would ignore the signal that
  // NestJS sends again after the clean-up.
  app.enableShutdownHooks(undefined, { useProcessExit: true });

  const port = process.env.PORT ? Number(process.env.PORT) : 3001;

  await app.listen(port);

  console.log(`ToolTrack API running at http://localhost:${port}`);
}

void bootstrap();
