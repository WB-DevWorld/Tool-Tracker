import { ServiceUnavailableException } from '@nestjs/common';

import type { PrismaService } from '../prisma/index.js';
import { ReadyController } from './ready.controller.js';

const withDatabase = (query: () => Promise<unknown>) =>
  new ReadyController({ $queryRaw: query } as unknown as PrismaService);

describe('ReadyController', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is ready when the database answers', async () => {
    const health = withDatabase(() => Promise.resolve([{ one: 1 }]));
    expect(await health.checkReady()).toEqual({
      status: 'ready',
      service: 'tooltrack-api',
    });
  });

  it('answers 503 without the cause when the database fails', async () => {
    const health = withDatabase(() =>
      Promise.reject(new Error('password for user "secret-name" failed')),
    );
    const error = await health.checkReady().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    const failure = error as ServiceUnavailableException;
    expect(failure.getStatus()).toBe(503);
    expect(failure.getResponse()).toEqual({
      status: 'unavailable',
      service: 'tooltrack-api',
    });
  });

  it('answers 503 when the database hangs', async () => {
    vi.useFakeTimers();
    const health = withDatabase(() => new Promise(() => {}));
    const answer = expect(health.checkReady()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await vi.advanceTimersByTimeAsync(3000);
    await answer;
  });
});
