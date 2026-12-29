import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { startApi } from './start-api.js';

// The database refuses one tool name and one email address, and repeats them
// in its error: the way real failures carry what people typed.
const secret = `private${crypto.randomUUID().slice(0, 8)}`;
// Made up for each run.
const password = crypto.randomUUID();
const refused = `${secret}@example.com`;
const trigger = `refuse_${secret}`;

describe('the error log', () => {
  let child: ChildProcess;
  let base: string;
  let cookie = '';
  let output = '';
  let workspace = '';
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });

  async function send(path: string, body?: object | string, headers = {}) {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        origin: base,
        cookie,
        ...headers,
      },
      body: typeof body === 'object' ? JSON.stringify(body) : body,
    });
    const number = response.headers.get('x-error-number');
    return { response, number, text: await response.text() };
  }

  // A row is written just after the answer has gone out.
  async function row(number: string | null) {
    if (!number) throw new Error('The answer has no error number');
    expect(number).toMatch(/^\d{3}-\d{3}-\d{3}$/);
    for (let i = 0; i < 50; i++) {
      const found = await db.errorLog.findFirst({ where: { number } });
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`${number} is not in the error log`);
  }

  beforeAll(async () => {
    await db.$executeRawUnsafe(`
      CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'refused: %', row_to_json(NEW); END $$`);
    await db.$executeRawUnsafe(
      `CREATE TRIGGER ${trigger} BEFORE INSERT ON workspace_tools
       FOR EACH ROW WHEN (NEW.name = '${secret}') EXECUTE FUNCTION ${trigger}()`,
    );
    await db.$executeRawUnsafe(
      `CREATE TRIGGER ${trigger} BEFORE INSERT ON "user"
       FOR EACH ROW WHEN (NEW.email = '${refused}') EXECUTE FUNCTION ${trigger}()`,
    );
    ({ base, child } = await startApi({ NODE_ENV: 'production' }));
    const keep = (chunk: Buffer) => (output += chunk.toString('utf8'));
    child.stdout!.on('data', keep);
    child.stderr!.on('data', keep);

    const { response } = await send('/api/auth/sign-up/email', {
      email: `errors-${crypto.randomUUID()}@example.com`,
      password,
      name: 'Error suite',
    });
    cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    const created = await send(
      '/api/v2/workspaces',
      { name: 'Error suite', timeZone: 'Africa/Accra', defaultCurrency: 'GHS' },
      { 'idempotency-key': crypto.randomUUID() },
    );
    workspace = (JSON.parse(created.text) as { id: string }).id;
  }, 30_000);

  afterAll(async () => {
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    await db.$executeRawUnsafe(`DROP FUNCTION ${trigger}() CASCADE`);
    await db.$disconnect();
  });

  it('keeps a failure under the number the person gets', async () => {
    const { response, number, text } = await send(
      `/api/v2/workspaces/${workspace}/tools?from=${secret}`,
      { name: secret, category: 'Other', access: 'Free', status: 'Active' },
      { 'idempotency-key': crypto.randomUUID() },
    );
    expect(response.status).toBe(500);
    expect(response.headers.get('content-type')).toContain(
      'application/problem+json',
    );
    expect(JSON.parse(text)).toMatchObject({
      code: 'INTERNAL_ERROR',
      requestId: number,
    });
    expect(text).not.toContain(secret);

    const saved = await row(number);
    expect(saved).toMatchObject({
      status: 500,
      method: 'POST',
      route: '/api/v2/workspaces/:workspaceId/tools',
    });
    expect(saved.kind).toMatch(/Error/);
    expect(saved.places.join()).toMatch(
      /dist\/workspaces\/\w+\.service\.js:\d/,
    );
    // Nothing that was typed, and no account or workspace.
    const kept = JSON.stringify(saved);
    expect(kept).not.toContain(secret);
    expect(kept).not.toContain(workspace);
    expect(output).toContain(number);
    expect(output).not.toContain(secret);
    expect(output).not.toContain(password);
    expect(output).not.toContain(workspace);
  });

  it('covers sign-up, whose errors the sign-in library writes itself', async () => {
    const signedIn = cookie;
    cookie = '';
    const { response, number, text } = await send('/api/auth/sign-up/email', {
      email: refused,
      password,
      name: secret,
    });
    cookie = signedIn;
    // The library blames the person (422); it was a failure all the same.
    expect(response.status).toBe(422);
    expect(text).not.toContain(secret);
    const saved = await row(number);
    expect(saved).toMatchObject({
      status: 422,
      route: '/api/auth/sign-up/email',
    });
    expect(saved.kind).toMatch(/^Prisma/);
    expect(JSON.stringify(saved)).not.toContain(secret);
    expect(output).not.toContain(secret);
    expect(output).not.toContain(password);
  });

  it('keeps a request only a fault of ours can send, not a refusal', async () => {
    const path = `/api/v2/workspaces/${workspace}/tools`;
    const faulty = await send(path, {
      name: 'No key',
      category: 'Other',
      access: 'Free',
      status: 'Active',
    });
    expect(faulty.response.status).toBe(400);
    expect(JSON.parse(faulty.text)).toMatchObject({ requestId: faulty.number });
    expect((await row(faulty.number)).code).toBe('IDEMPOTENCY_KEY_REQUIRED');

    const missing = `/api/v2/workspaces/${crypto.randomUUID()}/tools`;
    const written = () => output.split('"event":"error"').length;
    const before = written();
    for (const [status, to, body] of [
      [404, missing, undefined],
      [400, path, `{"name": ${secret}`],
      [401, '/api/auth/sign-in/email', { email: refused, password }],
    ] as const) {
      const { response, number } = await send(to, body);
      expect(response.status).toBe(status);
      expect(number).toBeNull();
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(written()).toBe(before);
    expect(output).not.toContain(secret);
    expect(output).not.toContain(password);
  });

  it('gives a crash in the browser a number, and nothing else a way in', async () => {
    const crash = {
      kind: 'TypeError',
      view: 'tools',
      places: ['Tracker _next/static/chunks/app-1a2b.js:1:234'],
    };
    const signedIn = cookie;
    cookie = '';
    const report = (body: object) => send('/api/v2/browser-errors', body);
    const { response, number } = await report(crash);
    expect(response.status).toBe(204);
    expect(await row(number)).toMatchObject({
      status: 0,
      code: 'BROWSER',
      method: 'PAGE',
      route: '#/tools',
      kind: crash.kind,
      places: crash.places,
    });

    for (const wrong of [
      { ...crash, message: secret },
      { ...crash, kind: `Error: ${refused}` },
      { ...crash, view: 's/AbC123' },
      { ...crash, places: [`https://example.com/${secret}`] },
      { ...crash, places: Array<string>(6).fill(crash.places[0]) },
    ]) {
      const { response, number } = await report(wrong);
      expect(response.status).toBe(422);
      expect(number).toBeNull();
    }

    // Past its share, a crash gets no number and leaves no line.
    const answers = [];
    for (let i = 0; i < 12; i++) answers.push(await report(crash));
    cookie = signedIn;
    expect(answers.filter((a) => a.response.status === 204)).toHaveLength(9);
    expect(answers.at(-1)).toMatchObject({ number: null });
    expect(answers.at(-1)!.response.status).toBe(429);
    expect(output).not.toContain(secret);
  });
});
