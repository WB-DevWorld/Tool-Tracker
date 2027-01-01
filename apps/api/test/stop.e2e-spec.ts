import { once } from 'node:events';

import { startApi } from './start-api.js';

// In its container the API is the first program, which ignores a signal it
// sends to itself. It must end by its own exit after the clean-up; otherwise
// idle database connections keep it alive until Docker kills it.
it('ends by itself on a stop signal, also after it was used', async () => {
  const { child, base } = await startApi({});
  const used = await fetch(`${base}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({
      name: 'Stop',
      email: `stop-${crypto.randomUUID()}@example.com`,
      password: crypto.randomUUID(),
    }),
  });
  expect(used.status).toBe(200);
  const ended = once(child, 'exit');
  child.kill('SIGTERM');
  expect(await ended).toEqual([0, null]);
});
