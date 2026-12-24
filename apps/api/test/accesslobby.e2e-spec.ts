import { type ChildProcess, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

import { PrismaPg } from '@prisma/adapter-pg';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

import { PrismaClient } from '../src/generated/prisma/client.js';

type Person = {
  sub: string;
  id: string;
  email: string;
  name: string;
  verified: boolean;
};

const person = (name: string): Person => ({
  sub: randomUUID(),
  id: randomUUID(),
  email: `${name}-${randomUUID()}@example.com`,
  name,
  verified: true,
});

// A stand-in for AccessLobby: the sign-in service and its API on one origin.
class FakeLobby {
  origin = '';
  who!: Person;
  versions = ['accesslobby.peer-session.v0.1', 'accesslobby.peer-session.v0.2'];
  down = false;
  entry: { status: number; error?: string } = { status: 200 };
  shortReceipt = 900;
  tamper: Record<string, unknown> = {};
  authenticatedAt: number | undefined;
  receipts = new Map<string, boolean>();
  refresh = new Set<string>();
  refreshes = 0;
  reused = 0;
  ended = 0;
  tokenRequests: { authorization?: string; form: URLSearchParams }[] = [];
  private codes = new Map<string, URLSearchParams>();
  private keys!: Awaited<ReturnType<typeof generateKeyPair>>;
  server!: Server;

  async start() {
    this.keys = await generateKeyPair('RS256');
    this.server = createServer((request, response) => {
      void this.handle(request, response);
    }).listen(0, '127.0.0.1');
    await once(this.server, 'listening');
    this.origin = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  // What the person does on AccessLobby's pages: sign in and come back.
  approve(location: string) {
    const query = new URL(location).searchParams;
    const code = randomUUID();
    this.codes.set(code, query);
    return `?${new URLSearchParams({ code, state: query.get('state')!, iss: this.origin })}`;
  }

  private sign(claims: Record<string, unknown>, audience: string) {
    return new SignJWT({ sub: this.who.sub, sid: 'sid-1', ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(this.origin)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(this.keys.privateKey);
  }

  private async tokens(nonce?: string) {
    const refresh = randomUUID();
    this.refresh.add(refresh);
    return {
      access_token: await this.sign({ azp: 'tool-tracker' }, 'accesslobby-api'),
      id_token: await this.sign(
        {
          nonce,
          email: this.who.email,
          email_verified: this.who.verified,
          name: this.who.name,
          auth_time: this.authenticatedAt ?? Math.floor(Date.now() / 1000),
          ...this.tamper,
        },
        'tool-tracker',
      ),
      refresh_token: refresh,
    };
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    let raw = '';
    for await (const chunk of request) raw += String(chunk);
    const send = (status: number, body: object) =>
      response
        .writeHead(status, { 'content-type': 'application/json' })
        .end(JSON.stringify(body));
    const path = new URL(request.url!, this.origin).pathname;
    if (this.down) return send(503, { error: 'identity_unavailable' });
    const receipt = String(request.headers.authorization).replace(
      'PeerSession ',
      '',
    );
    switch (path) {
      case '/.well-known/openid-configuration':
        return send(200, {
          issuer: this.origin,
          authorization_endpoint: `${this.origin}/auth`,
          token_endpoint: `${this.origin}/token`,
          jwks_uri: `${this.origin}/certs`,
          end_session_endpoint: `${this.origin}/logout`,
        });
      case '/certs':
        return send(200, {
          keys: [{ ...(await exportJWK(this.keys.publicKey)), kid: 'k1' }],
        });
      case '/token': {
        const form = new URLSearchParams(raw);
        this.tokenRequests.push({
          authorization: request.headers.authorization,
          form,
        });
        if (form.get('grant_type') === 'refresh_token') {
          if (!this.refresh.delete(form.get('refresh_token')!)) {
            this.reused++;
            return send(400, { error: 'invalid_grant' });
          }
          this.refreshes++;
          return send(200, await this.tokens());
        }
        const asked = this.codes.get(form.get('code')!);
        this.codes.delete(form.get('code')!);
        const challenge = createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url');
        if (
          asked?.get('code_challenge') !== challenge ||
          asked.get('redirect_uri') !== form.get('redirect_uri')
        )
          return send(400, { error: 'invalid_grant' });
        return send(200, await this.tokens(asked.get('nonce')!));
      }
      case '/v1/consumer-capabilities':
        return send(200, { peerSessionVersions: this.versions });
      case '/v1/application-entry':
        return send(
          this.entry.status,
          this.entry.error
            ? { error: this.entry.error }
            : { clientId: 'tool-tracker', admitted: true },
        );
      case '/v1/me': {
        const long = request.headers['x-accesslobby-session-receipt'] === '2';
        const value = randomBytes(32).toString('base64url');
        this.receipts.set(value, true);
        const now = Math.floor(Date.now() / 1000);
        return send(200, {
          contract: 'accesslobby.identity.v0.1',
          person: { id: this.who.id, status: 'active' },
          peerSession: {
            contract: `accesslobby.peer-session.v0.${long ? 2 : 1}`,
            receipt: value,
            expiresAt: now + (long ? 12 * 3600 : this.shortReceipt),
            ...(long ? { idleExpiresAt: now + 7200 } : {}),
          },
        });
      }
      case '/v1/peer-sessions/status':
        return this.receipts.has(receipt)
          ? send(200, { active: this.receipts.get(receipt) })
          : send(401, { error: 'invalid_peer_session' });
      case '/v1/peer-sessions/end':
        this.ended++;
        this.receipts.set(receipt, false);
        return send(200, { active: false, ended: true });
      default:
        return send(404, { error: 'not_found' });
    }
  }
}

// A browser's cookies, following each Set-Cookie.
class Browser {
  jar = new Map<string, string>();
  constructor(readonly base: string) {}
  async go(path: string, init: RequestInit = {}) {
    const response = await fetch(this.base + path, {
      redirect: 'manual',
      ...init,
      headers: {
        origin: this.base,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        cookie: [...this.jar].map((pair) => pair.join('=')).join('; '),
      },
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...rest] = line.split(';');
      const at = pair.indexOf('=');
      if (rest.some((part) => part.trim().toLowerCase() === 'max-age=0'))
        this.jar.delete(pair.slice(0, at));
      else this.jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  }
  post(path: string, body: object = {}) {
    return this.go(path, { method: 'POST', body: JSON.stringify(body) });
  }
  async session() {
    return this.go('/api/v1/session');
  }
}

const servers: ChildProcess[] = [];
async function startApi(env: Record<string, string>) {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address() as AddressInfo;
  await new Promise((resolve) => socket.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['dist/main.js'], {
    env: {
      ...process.env,
      // Not production: there Better Auth limits requests per visitor.
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      PORT: String(port),
      BETTER_AUTH_URL: base,
      WEB_ORIGIN: base,
      BETTER_AUTH_SECRET:
        'disposable-ci-auth-secret-with-at-least-32-characters',
      ...env,
    },
    stdio: 'ignore',
  });
  servers.push(child);
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('API exited during startup');
    const ok = await fetch(`${base}/api/v1/health`).then(
      (response) => response.ok,
      () => false,
    );
    if (ok) return base;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('API readiness timed out');
}

describe('AccessLobby sign-in', () => {
  const lobby = new FakeLobby();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
  const people: Person[] = [];
  let base: string;
  let only: string;
  let short: string;

  beforeAll(async () => {
    await lobby.start();
    const env = {
      ACCESSLOBBY_CLIENT_ID: 'tool-tracker',
      ACCESSLOBBY_ISSUER: lobby.origin,
      ACCESSLOBBY_API: lobby.origin,
      ACCESSLOBBY_WEB: lobby.origin,
    };
    [base, only, short] = await Promise.all([
      startApi(env),
      startApi({
        ...env,
        PASSWORD_SIGN_IN: 'off',
        ACCESSLOBBY_CLIENT_SECRET: 'client secret',
      }),
      startApi({ ...env, ACCESSLOBBY_SHORT_RECEIPTS: 'on' }),
    ]);
  }, 40_000);

  afterAll(async () => {
    for (const child of servers) child.kill();
    lobby.server.close();
    await prisma.user.deleteMany({
      where: { email: { in: people.map(({ email }) => email) } },
    });
    await prisma.$disconnect();
  });

  beforeEach(() => {
    lobby.down = false;
    lobby.entry = { status: 200 };
    lobby.shortReceipt = 900;
    lobby.tamper = {};
    lobby.authenticatedAt = undefined;
    lobby.versions = [
      'accesslobby.peer-session.v0.1',
      'accesslobby.peer-session.v0.2',
    ];
    lobby.who = person('ama');
    people.push(lobby.who);
  });

  async function arrive(browser: Browser, query = '') {
    const sent = await browser.go(`/api/auth/accesslobby/sign-in${query}`);
    const location = sent.headers.get('location')!;
    const returned = await browser.go(
      `/api/auth/accesslobby/callback${lobby.approve(location)}`,
    );
    return {
      asked: new URL(location),
      landed: returned.headers.get('location'),
    };
  }
  const row = async () =>
    prisma.accessLobbySession.findFirstOrThrow({
      where: { session: { user: { accessLobby: { subject: lobby.who.sub } } } },
    });
  // Makes the next request due for a check, as if time had passed.
  const later = async (seconds: number) => {
    const { sessionId, checkedAt } = await row();
    await prisma.accessLobbySession.update({
      where: { sessionId },
      data: { checkedAt: new Date(checkedAt.getTime() - seconds * 1000) },
    });
  };
  const signUp = async (browser: Browser, email: string) => {
    const response = await browser.post('/api/auth/sign-up/email', {
      email,
      name: 'Password person',
      password: 'a-long-password',
    });
    expect(response.status).toBe(200);
  };

  it('creates the account once and finds it again, even after an email change', async () => {
    const browser = new Browser(base);
    const { asked, landed } = await arrive(browser, '?create=1');
    expect(landed).toBe(`${base}/?sign-in=done#/overview`);
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({
      response_type: 'code',
      client_id: 'tool-tracker',
      redirect_uri: `${base}/api/auth/accesslobby/callback`,
      code_challenge_method: 'S256',
      prompt: 'create',
    });
    const first = (await (await browser.session()).json()) as {
      user: { id: string; email: string };
    };
    expect(first.user.email).toBe(lobby.who.email);

    lobby.who = { ...lobby.who, email: `new-${lobby.who.email}` };
    people.push(lobby.who);
    const other = new Browser(base);
    await arrive(other);
    const second = (await (await other.session()).json()) as typeof first;
    expect(second.user).toMatchObject({
      id: first.user.id,
      email: lobby.who.email,
    });
  });

  it('keeps receipts and tokens out of the browser and encrypted at rest', async () => {
    const browser = new Browser(base);
    await arrive(browser);
    const [receipt] = [...lobby.receipts.keys()].slice(-1);
    const stored = await row();
    expect(stored.receipt).not.toContain(receipt);
    expect(stored.refreshToken).toBeNull();
    expect([...browser.jar.values()].join()).not.toContain(receipt);
    expect(stored.endsAt.getTime() - Date.now()).toBeLessThan(12.1 * 3_600_000);
  });

  it('refuses a forged, repeated or foreign return and creates nothing', async () => {
    const browser = new Browser(base);
    const sent = await browser.go('/api/auth/accesslobby/sign-in');
    const back = lobby.approve(sent.headers.get('location')!);
    const path = '/api/auth/accesslobby/callback';
    const expired = `${base}/?sign-in=expired#/welcome`;
    // Another browser holds no matching flow.
    const stranger = await new Browser(base).go(path + back);
    expect(stranger.headers.get('location')).toBe(expired);
    const wrongState = await browser.go(
      path + back.replace(/state=[^&]+/, 'state=x'),
    );
    expect(wrongState.headers.get('location')).toBe(expired);
    // The flow is spent after one return.
    expect((await browser.go(path + back)).headers.get('location')).toBe(
      expired,
    );
    for (const tamper of [{ nonce: 'x' }, { azp: 'other' }, { sid: 'other' }]) {
      lobby.tamper = tamper;
      expect((await arrive(browser)).landed).toBe(expired);
    }
    expect((await browser.session()).status).toBe(401);
    expect(await prisma.user.count({ where: { email: lobby.who.email } })).toBe(
      0,
    );
  });

  it('says why someone may not enter, without an account', async () => {
    const browser = new Browser(base);
    const cases = [
      ['application_entry_denied', 'denied'],
      ['application_signup_closed', 'closed'],
      ['identity_suspended', 'suspended'],
      ['something_new', 'setup'],
    ];
    for (const [error, kind] of cases) {
      lobby.entry = { status: 403, error };
      expect((await arrive(browser)).landed).toContain(`sign-in=${kind}#`);
    }
    lobby.entry = { status: 200 };
    lobby.who.verified = false;
    expect((await arrive(browser)).landed).toContain('sign-in=unverified#');
    const refused = await browser.go('/api/auth/accesslobby/sign-in');
    const state = new URL(refused.headers.get('location')!).searchParams.get(
      'state',
    );
    const cancelled = await browser.go(
      `/api/auth/accesslobby/callback?error=access_denied&state=${state}`,
    );
    expect(cancelled.headers.get('location')).toContain('sign-in=cancelled#');
    expect(await prisma.user.count({ where: { email: lobby.who.email } })).toBe(
      0,
    );
  });

  it('ends the session once AccessLobby does', async () => {
    const browser = new Browser(base);
    await arrive(browser);
    expect((await browser.session()).status).toBe(200);
    for (const receipt of lobby.receipts.keys())
      lobby.receipts.set(receipt, false);
    // Checked less than 30 seconds ago, so not asked again yet.
    expect((await browser.session()).status).toBe(200);
    await later(31);
    expect((await browser.session()).status).toBe(401);
    expect(await (await browser.go('/api/auth/get-session')).json()).toBeNull();
  });

  it('holds for 90 seconds when AccessLobby is down, then says try again', async () => {
    const browser = new Browser(base);
    await arrive(browser);
    lobby.down = true;
    await later(40);
    expect((await browser.session()).status).toBe(200);
    await later(60);
    const refused = await browser.session();
    expect(refused.status).toBe(503);
    expect(await refused.json()).toMatchObject({
      code: 'SIGN_IN_CHECK_UNAVAILABLE',
      retryable: true,
    });
    // The session is kept, not ended, and still signs out.
    expect(await row()).toBeTruthy();
    expect((await browser.post('/api/auth/sign-out')).status).toBe(200);
    expect((await browser.session()).status).toBe(401);
  });

  it('renews short receipts, using each token once under parallel requests', async () => {
    lobby.versions = ['accesslobby.peer-session.v0.1'];
    lobby.shortReceipt = 60;
    const browser = new Browser(base);
    await arrive(browser);
    const before = await row();
    expect(before.refreshToken).not.toBeNull();
    lobby.refreshes = 0;
    lobby.shortReceipt = 900;
    const all = await Promise.all(
      Array.from({ length: 8 }, () => browser.session()),
    );
    expect(all.map(({ status }) => status)).toEqual(Array(8).fill(200));
    expect(lobby.refreshes).toBe(1);
    expect(lobby.reused).toBe(0);
    const after = await row();
    expect(after.receiptExpiresAt.getTime()).toBeGreaterThan(
      before.receiptExpiresAt.getTime(),
    );
    expect(after.endsAt).toEqual(before.endsAt);

    // Not in the first half of a receipt, but well before it runs out.
    for (const [minutes, refreshes] of [
      [8, 1],
      [6, 2],
    ] as const) {
      await prisma.accessLobbySession.update({
        where: { sessionId: after.sessionId },
        data: { receiptExpiresAt: new Date(Date.now() + minutes * 60_000) },
      });
      expect((await browser.session()).status).toBe(200);
      expect(lobby.refreshes).toBe(refreshes);
    }

    // Away until the receipt ran out: it renews on return.
    await prisma.accessLobbySession.update({
      where: { sessionId: after.sessionId },
      data: { receiptExpiresAt: new Date(Date.now() - 1000) },
    });
    expect((await browser.session()).status).toBe(200);
    // Unless AccessLobby no longer accepts the renewal.
    await prisma.accessLobbySession.update({
      where: { sessionId: after.sessionId },
      data: { receiptExpiresAt: new Date(Date.now() - 1000) },
    });
    lobby.refresh.clear();
    expect((await browser.session()).status).toBe(401);
  });

  it('asks for a new sign-in, once, when AccessLobby offers an ended one', async () => {
    lobby.entry = { status: 401, error: 'session_ended' };
    const browser = new Browser(base);
    const first = await arrive(browser);
    expect(first.asked.searchParams.get('prompt')).toBeNull();
    expect(first.landed).toBe(`${base}/api/auth/accesslobby/sign-in?again=1`);
    // Still ended after that: say so instead of going round again.
    const second = await arrive(browser, '?again=1');
    expect(second.asked.searchParams.get('prompt')).toBe('login');
    expect(second.landed).toBe(`${base}/?sign-in=ended#/welcome`);
    lobby.entry = { status: 200 };
    expect((await arrive(browser, '?again=1')).landed).toContain('done');
    expect((await browser.session()).status).toBe(200);
  });

  it('uses short receipts where long ones are offered, when asked to', async () => {
    const soon = () => Date.now() + 20 * 60_000;
    await arrive(new Browser(base));
    const long = await row();
    expect(long.receiptExpiresAt.getTime()).toBeGreaterThan(soon());
    expect(long.refreshToken).toBeNull();
    lobby.who = person('esi');
    people.push(lobby.who);
    await arrive(new Browser(short));
    const brief = await row();
    expect(brief.receiptExpiresAt.getTime()).toBeLessThan(soon());
    expect(brief.refreshToken).not.toBeNull();
  });

  it('never outlives twelve hours', async () => {
    const browser = new Browser(base);
    await arrive(browser);
    const { sessionId } = await row();
    await prisma.accessLobbySession.update({
      where: { sessionId },
      data: { endsAt: new Date(Date.now() - 1000) },
    });
    expect((await browser.session()).status).toBe(401);
  });

  it('never joins accounts by email, but connects them with both proofs', async () => {
    const browser = new Browser(base);
    await signUp(browser, lobby.who.email);
    const mine = (await (await browser.session()).json()) as {
      user: { id: string };
    };
    expect((await arrive(new Browser(base))).landed).toBe(
      `${base}/?sign-in=account-exists#/welcome`,
    );

    // An old AccessLobby sign-in is not a second proof.
    lobby.authenticatedAt = Math.floor(Date.now() / 1000) - 600;
    expect((await arrive(browser, '?connect=1')).landed).toBe(
      `${base}/?connect=expired#/overview`,
    );
    lobby.authenticatedAt = undefined;
    const { asked, landed } = await arrive(browser, '?connect=1');
    expect(asked.searchParams.get('prompt')).toBe('login');
    expect(landed).toBe(`${base}/?connect=done#/overview`);
    const options = await browser.go('/api/auth/accesslobby/options');
    expect(await options.json()).toMatchObject({
      accessLobby: true,
      passwords: true,
      connected: true,
      hasPassword: true,
      viaAccessLobby: false,
    });

    const other = new Browser(base);
    expect((await arrive(other)).landed).toContain('sign-in=done');
    expect(await (await other.session()).json()).toMatchObject({
      user: { id: mine.user.id },
    });

    // The same AccessLobby person can't join a second account.
    const second = new Browser(base);
    const spare = person('kofi');
    people.push(spare);
    await signUp(second, spare.email);
    expect((await arrive(second, '?connect=1')).landed).toContain(
      'connect=linked-elsewhere',
    );

    // Disconnecting ends AccessLobby sessions and keeps the password one.
    expect(
      (await browser.post('/api/auth/accesslobby/disconnect')).status,
    ).toBe(200);
    expect((await other.session()).status).toBe(401);
    expect((await browser.session()).status).toBe(200);
  });

  it('drops a connection when the asking session is gone or replaced', async () => {
    const browser = new Browser(base);
    const spare = person('esi');
    people.push(spare);
    await signUp(browser, spare.email);
    const sent = await browser.go('/api/auth/accesslobby/sign-in?connect=1');
    await browser.post('/api/auth/sign-out');
    const returned = await browser.go(
      `/api/auth/accesslobby/callback${lobby.approve(sent.headers.get('location')!)}`,
    );
    expect(returned.headers.get('location')).toContain('connect=expired');
    expect(
      await prisma.accessLobbyIdentity.count({
        where: { subject: lobby.who.sub },
      }),
    ).toBe(0);
  });

  it('replaces whoever was signed in before', async () => {
    const browser = new Browser(base);
    await arrive(browser);
    const old = new Browser(base);
    old.jar = new Map(browser.jar);
    lobby.who = person('yaw');
    people.push(lobby.who);
    await arrive(browser);
    expect(await (await browser.session()).json()).toMatchObject({
      user: { email: lobby.who.email },
    });
    expect((await old.session()).status).toBe(401);
  });

  it('signs out of every connected app on request', async () => {
    const browser = new Browser(base);
    await arrive(browser);
    const ended = lobby.ended;
    const response = await browser.post('/api/auth/accesslobby/sign-out');
    const { url, everywhere } = (await response.json()) as {
      url: string;
      everywhere: boolean;
    };
    expect(everywhere).toBe(true);
    expect(lobby.ended).toBe(ended + 1);
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      client_id: 'tool-tracker',
      post_logout_redirect_uri: `${base}/`,
    });
    expect((await browser.session()).status).toBe(401);
  });

  it('can be the only way in, with a client secret', async () => {
    const browser = new Browser(only);
    const refused = await browser.post('/api/auth/sign-up/email', {
      email: lobby.who.email,
      name: 'x',
      password: 'a-long-password',
    });
    expect(refused.ok).toBe(false);
    expect((await arrive(browser)).landed).toContain('sign-in=done');
    const { authorization } = lobby.tokenRequests.at(-1)!;
    expect(Buffer.from(authorization!.split(' ')[1], 'base64').toString()).toBe(
      'tool-tracker:client%20secret',
    );
    // Nobody can remove their only way in.
    expect(
      (await browser.post('/api/auth/accesslobby/disconnect')).status,
    ).toBe(409);
  });

  it('is off without a client, and passwords cannot be off then', async () => {
    const plain = await startApi({ ACCESSLOBBY_CLIENT_ID: '' });
    const browser = new Browser(plain);
    const options = await browser.go('/api/auth/accesslobby/options');
    expect(await options.json()).toMatchObject({
      accessLobby: false,
      passwords: true,
    });
    expect((await browser.go('/api/auth/accesslobby/sign-in')).status).toBe(
      404,
    );
    await expect(startApi({ PASSWORD_SIGN_IN: 'off' })).rejects.toThrow(
      'exited',
    );
  }, 30_000);
});
