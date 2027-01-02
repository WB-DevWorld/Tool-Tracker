import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';

import { expiredRows } from './auth/public.js';
import { errorKind, removeOldErrors } from './errors/index.js';
import { PrismaService } from './prisma/index.js';
import { spentRows } from './workspaces/index.js';

const DAY = 86_400_000;

// Once a day, removes rows that can't be used or seen any more. Each module
// decides which of its own rows those are. Every row it removes is past its
// date, so a run that fails or comes twice does no harm.
@Injectable()
export class CleanUpService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('CleanUp');
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    const every = Number(process.env.CLEAN_UP_EVERY_MS) || DAY;
    const tick = () => {
      this.running ??= this.run().finally(() => (this.running = undefined));
    };
    this.timer = setInterval(tick, every);
    this.timer.unref();
    setTimeout(tick, Math.min(every, 60_000)).unref();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.running;
  }

  async run(now = Date.now()) {
    const removed: string[] = [];
    const kinds = { ...expiredRows, ...spentRows, errors: removeOldErrors };
    for (const [kind, remove] of Object.entries(kinds))
      try {
        const { count } = await remove(this.prisma, now);
        if (count) removed.push(`${kind} ${count}`);
      } catch (error) {
        // The others still go, and this one is tried again tomorrow.
        this.logger.error(`Cleaning up ${kind} failed: ${errorKind(error)}`);
      }
    if (removed.length) this.logger.log(`Removed: ${removed.join(', ')}`);
  }
}
