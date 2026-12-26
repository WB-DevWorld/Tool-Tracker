import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { type AddressInfo, createServer } from 'node:net';

// The API must know its own address before it starts, so a free port is picked
// and released first. Something else can take that port in between, even an
// outgoing connection of another test file. Only that is tried again.
const TRIES = 5;

async function freePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address() as AddressInfo;
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

export async function startApi(
  env: Record<string, string>,
  pickPort: () => Promise<number> = freePort,
): Promise<{ base: string; child: ChildProcess }> {
  for (let tried = 1; ; tried++) {
    const port = await pickPort();
    const base = `http://127.0.0.1:${port}`;
    const child = spawn(process.execPath, ['dist/main.js'], {
      env: {
        ...process.env,
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        PORT: String(port),
        BETTER_AUTH_URL: base,
        WEB_ORIGIN: base,
        BETTER_AUTH_SECRET:
          'disposable-ci-auth-secret-with-at-least-32-characters',
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let closed = false;
    const keep = (chunk: Buffer) => {
      output = (output + chunk.toString('utf8')).slice(-4000);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.once('close', () => (closed = true));

    for (let attempt = 0; attempt < 100 && !closed; attempt++) {
      const ok = await fetch(`${base}/api/v1/health`, {
        // Whatever took the port may accept the call and never answer.
        signal: AbortSignal.timeout(1000),
      }).then(
        (response) => response.ok,
        () => false,
      );
      if (ok && child.exitCode === null) return { base, child };
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    if (!closed) {
      child.kill();
      throw new Error(`API readiness timed out\n${output}`);
    }
    if (!output.includes('EADDRINUSE') || tried === TRIES)
      throw new Error(`API exited during startup\n${output}`);
  }
}
