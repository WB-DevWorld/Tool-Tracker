import { once } from 'node:events';
import { type AddressInfo, createServer } from 'node:net';
import { startApi } from './start-api.js';

describe('Starting the API for a test', () => {
  const taken = createServer();
  let port: number;

  beforeAll(async () => {
    taken.listen(0, '127.0.0.1');
    await once(taken, 'listening');
    port = (taken.address() as AddressInfo).port;
  });
  afterAll(() => {
    taken.close();
  });

  it('takes another port when the first one is in use', async () => {
    const free = createServer().listen(0, '127.0.0.1');
    await once(free, 'listening');
    const other = (free.address() as AddressInfo).port;
    await new Promise((resolve) => free.close(resolve));
    const ports = [port, other];
    const { base, child } = await startApi({ NODE_ENV: 'test' }, () =>
      Promise.resolve(ports.shift() ?? 0),
    );
    child.kill();
    expect(base).toBe(`http://127.0.0.1:${other}`);
  }, 30_000);

  it('does not try again for any other fault, and says what it was', async () => {
    let picks = 0;
    await expect(
      startApi({ NODE_ENV: 'test', PASSWORD_SIGN_IN: 'off' }, () => {
        picks++;
        return Promise.resolve(port);
      }),
    ).rejects.toThrow(/API exited during startup\n[^]*PASSWORD_SIGN_IN/);
    expect(picks).toBe(1);
  }, 30_000);
});
