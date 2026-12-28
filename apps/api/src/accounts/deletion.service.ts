import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';

import { removeUser, profiles } from '../auth/public.js';
import { CollectionsService } from '../collections/index.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/index.js';
import { ToolsService } from '../tools/index.js';
import { DeparturesService, Problem } from '../workspaces/index.js';

import { deletionSettings, removeAfter } from './settings.js';

const HOUR = 3_600_000;

// Deleting an account: the person asks, a waiting period runs in which
// everything still works and they can change their mind, and then the account
// is removed for good. Removing is off until its owner switches it on.
@Injectable()
export class DeletionService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('AccountDeletion');
  private readonly settings = deletionSettings();
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly departures: DeparturesService,
    private readonly tools: ToolsService,
    private readonly collections: CollectionsService,
  ) {}

  onApplicationBootstrap() {
    if (!this.settings.removing) return;
    const every = Number(process.env.ACCOUNT_REMOVAL_EVERY_MS) || HOUR;
    const tick = () => {
      this.running ??= this.run()
        .catch((error: unknown) => {
          this.logger.error(`Removing accounts failed: ${kind(error)}`);
        })
        .finally(() => (this.running = undefined));
    };
    this.timer = setInterval(tick, every);
    this.timer.unref();
    setTimeout(tick, Math.min(every, 30_000)).unref();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.running;
  }

  async status(userId: string) {
    const [row, handOver] = await Promise.all([
      this.prisma.accountDeletion.findUnique({ where: { userId } }),
      this.departures.handOvers(userId),
    ]);
    return {
      // How long someone who asks now would have.
      days: this.settings.days,
      // False until removing is switched on: the wish is kept until then.
      removing: this.settings.removing,
      request: row && {
        requestedAt: row.requestedAt.toISOString(),
        removeAfter: row.removeAfter.toISOString(),
      },
      // Teams that need another supervisor before the account can go.
      handOver,
    };
  }

  // Asking again changes nothing: the first date stands.
  async ask(userId: string) {
    const status = await this.status(userId);
    if (status.request) return status;
    if (status.handOver.length)
      throw new Problem(
        409,
        'LAST_SUPERVISOR',
        'Make someone else a supervisor of your teams first.',
      );
    const requestedAt = new Date();
    await this.prisma.accountDeletion.createMany({
      data: {
        userId,
        requestedAt,
        removeAfter: removeAfter(requestedAt, this.settings.days),
      },
      skipDuplicates: true,
    });
    return this.status(userId);
  }

  async withdraw(userId: string) {
    await this.prisma.accountDeletion.deleteMany({
      where: { userId, removedAt: null },
    });
    return this.status(userId);
  }

  // Removes every account whose waiting period is over. One that fails stays
  // for the next run and does not hold up the others.
  private async run() {
    const due = await this.prisma.accountDeletion.findMany({
      where: { removedAt: null, removeAfter: { lte: new Date() } },
      select: { userId: true },
      orderBy: { removeAfter: 'asc' },
    });
    let removed = 0;
    let held = 0;
    for (const { userId } of due)
      try {
        const done = await this.prisma.$transaction(
          (tx) => this.remove(tx, userId),
          { timeout: 60_000 },
        );
        if (done) removed++;
        else if (done === false) held++;
      } catch (error) {
        this.logger.error(`An account was not removed: ${kind(error)}`);
      }
    if (removed) this.logger.log(`Accounts removed: ${removed}`);
    if (held)
      this.logger.warn(
        `Accounts waiting for a team to be handed over: ${held}`,
      );
    await this.finish();
  }

  // Everything in one transaction: the account is there, or it is gone.
  // False when a team must be handed over first.
  private async remove(tx: Prisma.TransactionClient, userId: string) {
    // Withdrawing now waits for this, and finds nothing left to withdraw.
    const claimed = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM account_deletions
      WHERE "userId" = ${userId}
        AND "removedAt" IS NULL
        AND "removeAfter" <= ${new Date()}
      FOR UPDATE
    `;
    // Withdrawn, or done by another instance, a moment ago.
    if (!claimed.length) return undefined;
    const person = (await profiles(tx, [userId])).get(userId);
    const workspaceIds = await this.departures.leaveAll(
      tx,
      userId,
      person?.email,
    );
    if (!workspaceIds) return false;
    await this.collections.removeAll(userId, tx);
    await this.tools.removeAll(userId, tx);
    await removeUser(tx, userId);
    await tx.accountDeletion.update({
      where: { userId },
      data: { removedAt: new Date(), workspaceIds },
    });
    return true;
  }

  // Workspaces go last: one with files waits until they are out of DonLoft.
  private async finish() {
    const rows = await this.prisma.accountDeletion.findMany({
      where: { removedAt: { not: null }, finishedAt: null },
    });
    for (const { userId, workspaceIds } of rows)
      if (!(await this.departures.removeEmpty(workspaceIds)))
        await this.prisma.accountDeletion.update({
          where: { userId },
          data: { finishedAt: new Date(), workspaceIds: [] },
        });
  }
}

// The kind of failure, never whose account it was.
const kind = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError
    ? error.code
    : error instanceof Error
      ? error.name
      : 'unknown';
