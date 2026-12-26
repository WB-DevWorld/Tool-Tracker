import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';

import { AllowAnonymous } from '@thallesp/nestjs-better-auth';

import { PrismaService } from '../prisma/index.js';

// A database that hangs counts as down. Outside checks wait longer than this.
const DATABASE_TIMEOUT_MS = 3000;

// For checks from outside: 200 only when the database answers too. It is under
// /api/v2 because the tracker's server passes on nothing from /api/v1.
@AllowAnonymous()
@Controller('api/v2/health')
export class ReadyController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async checkReady(): Promise<{ status: string; service: string }> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('timeout')),
            DATABASE_TIMEOUT_MS,
          );
        }),
      ]);
    } catch {
      // Anyone can read this answer, so it doesn't say what went wrong.
      throw new ServiceUnavailableException({
        status: 'unavailable',
        service: 'tooltrack-api',
      });
    } finally {
      clearTimeout(timer);
    }
    return { status: 'ready', service: 'tooltrack-api' };
  }
}
