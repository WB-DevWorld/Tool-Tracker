import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';

import { startApi } from './start-api.js';

// A whole office can reach us from one address.
describe('many people behind one address', () => {
  let child: ChildProcess;
  let base: string;

  beforeAll(async () => {
    // The limits count only in production.
    ({ child, base } = await startApi({ NODE_ENV: 'production' }));
  });

  afterAll(async () => {
    child.kill();
    await once(child, 'exit');
  });

  const from = { 'x-forwarded-for': '198.51.100.7' };

  it.each(['get-session', 'accesslobby/options'])(
    'answers %s for all of them at once',
    async (path) => {
      const answers = await Promise.all(
        Array.from({ length: 300 }, () =>
          fetch(`${base}/api/auth/${path}`, { headers: from }),
        ),
      );
      expect(new Set(answers.map((x) => x.status))).toEqual(new Set([200]));
    },
  );

  it('still refuses guessing passwords', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const { status } = await fetch(`${base}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { ...from, origin: base, 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'nobody@example.com',
          password: crypto.randomUUID(),
        }),
      });
      statuses.push(status);
    }
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
  });
});
