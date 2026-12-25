import { type ChildProcess, spawn } from 'node:child_process';
import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  randomUUID,
} from 'node:crypto';
import { once } from 'node:events';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

import { PrismaPg } from '@prisma/adapter-pg';
import { calculateJwkThumbprint, jwtVerify } from 'jose';

import { PrismaClient } from '../src/generated/prisma/client.js';

const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const APP = randomUUID();
const SCOPE = randomUUID();
const PART = 1000;

type FakeUpload = {
  id: string;
  name: string;
  bytes: number;
  sha256: string;
  stage: string;
  fileId: string;
  versionId: string | null;
  parts: Map<number, Buffer>;
};

// A stand-in for DonLoft, and for the AccessLobby sign-in that lets apps in.
class FakeDonLoft {
  origin = '';
  uploads = new Map<string, FakeUpload>();
  files = new Map<
    string,
    { name: string; data: Buffer; revision: number; trashed: boolean }
  >();
  receipts = new Map<string, string>();
  tokens = new Set<string>();
  refuse?: { status: number; code: string };
  // Finishes the next upload but drops the connection instead of answering.
  loseAnswer = false;
  private server!: Server;

  constructor(private readonly publicKey: KeyObject) {}

  async start() {
    this.server = createServer((request, response) => {
      void this.handle(request, response);
    }).listen(0, '127.0.0.1');
    await once(this.server, 'listening');
    this.origin = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  stop() {
    this.server.closeAllConnections();
    this.server.close();
  }
  live() {
    return [...this.files.values()].filter((file) => !file.trashed);
  }

  private view(upload: FakeUpload) {
    const { id, stage, fileId, versionId } = upload;
    return {
      id,
      stage,
      fileId,
      versionId,
      partSize: PART,
      partCount: Math.ceil(upload.bytes / PART),
      parts: [...upload.parts].map(([index, data]) => ({
        index,
        sha256: sha(data),
      })),
    };
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks);
    const send = (status: number, body: object) =>
      response
        .writeHead(status, { 'content-type': 'application/json' })
        .end(JSON.stringify(body));
    const { pathname } = new URL(request.url!, this.origin);
    if (pathname === '/.well-known/openid-configuration')
      return send(200, { token_endpoint: `${this.origin}/token` });
    if (pathname === '/token') {
      const form = new URLSearchParams(raw.toString());
      try {
        const { payload, protectedHeader } = await jwtVerify(
          form.get('client_assertion')!,
          this.publicKey,
          { issuer: `machine-${APP}`, audience: this.origin },
        );
        if (
          payload.sub !== `machine-${APP}` ||
          payload.exp! - payload.iat! > 60 ||
          protectedHeader.kid !== (await calculateJwkThumbprint(this.publicKey))
        )
          throw new Error('bad proof');
      } catch {
        return send(401, { error: 'invalid_client' });
      }
      const token = randomUUID();
      this.tokens.add(token);
      return send(200, { access_token: token, expires_in: 300 });
    }
    const bearer = String(request.headers.authorization).slice(7);
    if (!this.tokens.has(bearer))
      return send(401, { code: 'app_sign_in_failed' });
    if (this.refuse)
      return send(this.refuse.status, { code: this.refuse.code });
    if (pathname === '/v1/scopes') return send(200, [{ id: SCOPE }]);
    const [kind, id, action, part] = pathname
      .replace(`/v1/scopes/${SCOPE}/`, '')
      .split('/');
    if (kind === 'uploads' && !id) {
      const key = String(request.headers['idempotency-key']);
      const earlier = this.receipts.get(key);
      if (earlier) return send(201, this.view(this.uploads.get(earlier)!));
      const input = JSON.parse(raw.toString()) as {
        name: string;
        bytes: number;
        sha256: string;
      };
      const upload: FakeUpload = {
        ...input,
        id: randomUUID(),
        stage: 'created',
        fileId: randomUUID(),
        versionId: null,
        parts: new Map(),
      };
      this.uploads.set(upload.id, upload);
      this.receipts.set(key, upload.id);
      return send(201, this.view(upload));
    }
    if (kind === 'uploads') {
      const upload = this.uploads.get(id)!;
      if (request.method === 'GET') return send(200, this.view(upload));
      if (request.method === 'DELETE') {
        upload.stage = 'aborted';
        return response.writeHead(204).end();
      }
      if (action === 'parts') {
        if (request.headers['x-part-sha256'] !== sha(raw))
          return send(422, { code: 'digest_mismatch' });
        upload.parts.set(Number(part), raw);
        return send(200, {});
      }
      const data = Buffer.concat(
        [...upload.parts].sort(([a], [b]) => a - b).map(([, value]) => value),
      );
      if (sha(data) !== upload.sha256)
        return send(422, { code: 'digest_mismatch' });
      upload.stage = 'ready';
      upload.versionId = randomUUID();
      this.files.set(upload.fileId, {
        name: upload.name,
        data,
        revision: 1,
        trashed: false,
      });
      if (this.loseAnswer) {
        this.loseAnswer = false;
        return request.socket.destroy();
      }
      return send(200, this.view(upload));
    }
    const file = this.files.get(id);
    if (!file || file.trashed) return send(404, { code: 'not_found' });
    if (action === 'versions')
      return response
        .writeHead(200, { 'content-type': 'text/html' })
        .end(file.data);
    if (action === 'trash') {
      if (request.headers['if-match'] !== `"${file.revision}"`)
        return send(412, { code: 'stale_revision' });
      file.trashed = true;
    }
    return send(200, { revision: file.revision });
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

type Reply = {
  status: number;
  headers: Headers;
  raw: Buffer;
  body: Record<string, unknown>;
};
type Files = {
  enabled: boolean;
  canAdd: boolean;
  canAddReceipt: boolean;
  entries: {
    id: string;
    name: string;
    bytes: number;
    addedBy: string;
    paymentId?: string;
    canRemove: boolean;
  }[];
};

describe('Attachments kept in DonLoft', () => {
  const keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const donloft = new FakeDonLoft(keys.publicKey);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
  let base: string;
  let off: string;

  beforeAll(async () => {
    await donloft.start();
    [base, off] = await Promise.all([
      startApi({
        DONLOFT_URL: donloft.origin,
        DONLOFT_ISSUER: donloft.origin,
        DONLOFT_APP_ID: APP,
        DONLOFT_PRIVATE_KEY: keys.privateKey
          .export({ type: 'pkcs8', format: 'der' })
          .toString('base64'),
        ATTACHMENT_SWEEP_EVERY_MS: '300',
      }),
      startApi({ DONLOFT_URL: donloft.origin, DONLOFT_APP_ID: '' }),
    ]);
  }, 40_000);

  afterAll(async () => {
    for (const child of servers) child.kill();
    donloft.stop();
    await prisma.$disconnect();
  });

  const password = `test-${randomUUID()}-Aa1!`;

  async function person(name: string) {
    const response = await fetch(`${base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({
        email: `${name.toLowerCase()}-${randomUUID()}@example.com`,
        password,
        name,
      }),
    });
    expect(response.ok).toBe(true);
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    return async (
      path: string,
      init: {
        method?: string;
        body?: object;
        file?: Buffer;
        key?: string;
        revision?: number;
        server?: string;
      } = {},
    ): Promise<Reply> => {
      const answer = await fetch(`${init.server ?? base}/api/v2${path}`, {
        method: init.method ?? (init.body || init.file ? 'POST' : 'GET'),
        headers: {
          origin: base,
          cookie,
          'idempotency-key': init.key ?? randomUUID(),
          ...(init.file ? { 'content-type': 'application/octet-stream' } : {}),
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.revision ? { 'if-match': `"${init.revision}"` } : {}),
        },
        body: init.file
          ? new Uint8Array(init.file)
          : init.body && JSON.stringify(init.body),
      });
      const raw = Buffer.from(await answer.arrayBuffer());
      const json = answer.headers.get('content-type')?.includes('json');
      return {
        status: answer.status,
        headers: answer.headers,
        raw,
        body: (json ? JSON.parse(raw.toString()) : {}) as Reply['body'],
      };
    };
  }
  type Person = Awaited<ReturnType<typeof person>>;

  const tool = (extra: object = {}) => ({
    name: 'Figma',
    category: 'Design',
    access: 'Free',
    status: 'Active',
    ...extra,
  });
  const upload = (
    at: string,
    kind: string,
    id: string,
    name = 'Receipt.pdf',
    paymentId?: string,
  ) =>
    `${at}/attachments?${new URLSearchParams({ kind, id, name, ...(paymentId ? { paymentId } : {}) })}`;
  const list = async (who: Person, at: string, kind: string, id: string) => {
    const reply = await who(`${at}/attachments?kind=${kind}&id=${id}`);
    expect(reply.status).toBe(200);
    return reply.body as unknown as Files;
  };
  const until = async (check: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 50; i++) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('It did not happen in time');
  };
  async function personal(who: Person) {
    const { body } = await who('/workspaces');
    const at = `/workspaces/${(body.entries as { id: string }[])[0].id}`;
    const made = await who(`${at}/tools`, { body: tool() });
    expect(made.status).toBe(201);
    return { at, id: String(made.body.id) };
  }
  async function team(lead: Person, staff: Record<string, Person>) {
    const made = await lead('/workspaces', {
      body: { name: 'Studio', timeZone: 'Africa/Accra' },
    });
    const at = `/workspaces/${String(made.body.id)}`;
    await lead(`${at}/branches`, {
      method: 'PUT',
      body: { branches: ['Accra', 'Kumasi'] },
    });
    for (const [place, who] of Object.entries(staff)) {
      const [role, branch] = place.split(' ');
      const invitation = await lead(`${at}/invitations`, {
        body: { role, ...(branch ? { branch } : {}) },
      });
      const joined = await who('/invitations/accept', {
        body: { token: invitation.body.token },
      });
      expect(joined.status).toBeLessThan(300);
    }
    return at;
  }

  it('stores a file, gives the same bytes back as a download, and removes it', async () => {
    const ama = await person('Ama');
    const { at, id } = await personal(ama);
    const data = Buffer.from('<script>alert(1)</script>'.repeat(150));
    const added = await ama(upload(at, 'tool', id, 'a/b "Käse"\u202E.html'), {
      file: data,
    });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({
      name: 'a-b "Käse".html',
      bytes: data.length,
      canRemove: true,
    });
    // DonLoft's identifiers stay on the server.
    expect(JSON.stringify(added.body)).not.toMatch(/fileId|versionId/u);

    const files = await list(ama, at, 'tool', id);
    expect(files).toMatchObject({ enabled: true, canAdd: true });
    expect(files.entries).toMatchObject([{ addedBy: 'Ama', canRemove: true }]);

    const path = `${at}/attachments/${String(added.body.id)}`;
    const got = await ama(`${path}/content`);
    expect(got.status).toBe(200);
    expect(got.raw.equals(data)).toBe(true);
    expect(got.headers.get('content-type')).toBe('application/octet-stream');
    expect(got.headers.get('content-disposition')).toMatch(/^attachment;/u);
    expect(got.headers.get('content-disposition')).toContain(
      encodeURIComponent('Käse'),
    );
    expect(got.headers.get('content-security-policy')).toContain('sandbox');
    expect(got.headers.get('x-content-type-options')).toBe('nosniff');
    expect(got.headers.get('cache-control')).toBe('private, no-store');

    expect((await ama(path, { method: 'DELETE' })).status).toBe(204);
    expect((await list(ama, at, 'tool', id)).entries).toEqual([]);
    expect((await ama(`${path}/content`)).status).toBe(404);
    expect((await ama(path, { method: 'DELETE' })).status).toBe(404);
    await until(() =>
      [...donloft.files.values()].every(
        (file) => !file.name.includes('Käse') || file.trashed,
      ),
    );
    const { body } = await ama(`${at}/activity`);
    expect(
      (body.entries as { action: string }[]).map(({ action }) => action),
    ).toEqual(
      expect.arrayContaining(['attachment.added', 'attachment.removed']),
    );
  });

  it('checks a request before storing anything', async () => {
    const [ama, eve] = [await person('Ama'), await person('Eve')];
    const { at, id } = await personal(ama);
    const before = donloft.uploads.size;
    const small = Buffer.from('hello');
    const path = upload(at, 'tool', id);

    expect((await eve(path, { file: small })).status).toBe(404);
    expect((await eve(`${at}/attachments?kind=tool&id=${id}`)).status).toBe(
      404,
    );
    expect(
      (await fetch(`${base}/api/v2${path}`, { method: 'POST' })).status,
    ).toBe(401);
    const wrongKind = await ama(upload(at, 'record', id), { file: small });
    expect(wrongKind.status).toBe(404);
    const noPayment = await ama(upload(at, 'tool', id, 'a.pdf', randomUUID()), {
      file: small,
    });
    expect(noPayment.status).toBe(404);
    expect((await ama(path, { file: Buffer.alloc(0) })).status).toBe(422);
    expect(
      (await ama(upload(at, 'tool', id, '..'), { file: small })).status,
    ).toBe(422);
    expect((await ama(path, { body: { a: 1 } })).status).toBe(415);
    const big = await ama(path, { file: Buffer.alloc(10 * 1024 * 1024 + 1) });
    expect(big.status).toBe(413);
    expect((await ama(path, { file: small, key: 'x' })).status).toBe(400);
    expect(donloft.uploads.size).toBe(before);
    // The largest file allowed arrives whole.
    const most = Buffer.alloc(10 * 1024 * 1024, 7);
    const kept = await ama(path, { file: most });
    expect(kept.status).toBe(201);
    const back = await ama(`${at}/attachments/${String(kept.body.id)}/content`);
    expect(back.raw.equals(most)).toBe(true);
  }, 60_000);

  it('follows team roles, branches, assignment and approval', async () => {
    const [lead, accra, kumasi, viewer, outsider] = await Promise.all(
      ['Lead', 'Kofi', 'Yaa', 'Vera', 'Eve'].map(person),
    );
    const at = await team(lead, {
      'Staff Accra': accra,
      'Staff Kumasi': kumasi,
      Viewer: viewer,
    });
    const file = Buffer.from('proof');
    const made = await lead(`${at}/tools`, { body: tool({ branch: 'Accra' }) });
    const id = String(made.body.id);

    const added = await accra(upload(at, 'tool', id), { file });
    expect(added.status).toBe(201);
    const path = `${at}/attachments/${String(added.body.id)}`;
    // Another branch and people outside can't tell that it exists.
    for (const who of [kumasi, viewer, outsider]) {
      expect((await who(`${at}/attachments?kind=tool&id=${id}`)).status).toBe(
        404,
      );
      expect((await who(`${path}/content`)).status).toBe(404);
      expect((await who(path, { method: 'DELETE' })).status).toBe(404);
      expect((await who(upload(at, 'tool', id), { file })).status).toBe(404);
    }
    // Knowing the file's id does not open it through another workspace.
    const own = await personal(kumasi);
    const through = `${own.at}/attachments/${String(added.body.id)}`;
    expect((await kumasi(`${through}/content`)).status).toBe(404);

    // An item without a branch: everyone reads, viewers change nothing, and
    // staff remove only their own files.
    const open = String((await lead(`${at}/tools`, { body: tool() })).body.id);
    const kofis = await accra(upload(at, 'tool', open), { file });
    const kofisPath = `${at}/attachments/${String(kofis.body.id)}`;
    expect(await list(viewer, at, 'tool', open)).toMatchObject({
      canAdd: false,
      entries: [{ canRemove: false, addedBy: 'Kofi' }],
    });
    expect((await viewer(`${kofisPath}/content`)).raw.equals(file)).toBe(true);
    expect((await viewer(upload(at, 'tool', open), { file })).status).toBe(403);
    expect((await viewer(kofisPath, { method: 'DELETE' })).status).toBe(403);
    expect(await list(kumasi, at, 'tool', open)).toMatchObject({
      canAdd: true,
      entries: [{ canRemove: false }],
    });
    expect((await kumasi(kofisPath, { method: 'DELETE' })).status).toBe(403);
    expect((await lead(kofisPath, { method: 'DELETE' })).status).toBe(204);

    // Work assigned to someone else is theirs.
    const members = (await lead(`${at}/members`)).body.entries as {
      userId: string;
      name: string;
    }[];
    const kofi = members.find(({ name }) => name === 'Kofi')!.userId;
    const his = await lead(`${at}/tools`, { body: tool({ assigneeId: kofi }) });
    const hisId = String(his.body.id);
    expect((await kumasi(upload(at, 'tool', hisId), { file })).status).toBe(
      403,
    );
    expect((await accra(upload(at, 'tool', hisId), { file })).status).toBe(201);

    // A record is closed while it waits for approval, and once approved.
    const template = await lead(`${at}/templates`, {
      body: {
        name: 'Visit',
        fields: [{ id: 'note', label: 'Note', kind: 'text', required: false }],
      },
    });
    const record = await accra(`${at}/records`, {
      body: {
        name: 'Boiler visit',
        category: 'Maintenance',
        templateId: template.body.id,
        templateVersion: 1,
        values: { note: 'Fine' },
        status: 'Complete',
      },
    });
    expect(record.status).toBe(201);
    const recordId = String(record.body.id);
    const proof = await accra(upload(at, 'record', recordId), { file });
    expect(proof.status).toBe(201);
    const proofPath = `${at}/attachments/${String(proof.body.id)}`;
    let revision = Number(record.body.revision);
    for (const action of ['Submit', 'Approve']) {
      const review = await lead(`${at}/records/${recordId}/reviews`, {
        body: { action },
        revision,
      });
      expect(review.status).toBeLessThan(300);
      revision = Number(review.body.revision);
      expect(await list(lead, at, 'record', recordId)).toMatchObject({
        canAdd: false,
        canAddReceipt: action === 'Approve',
        entries: [{ canRemove: false }],
      });
      expect(
        (await lead(upload(at, 'record', recordId), { file })).status,
      ).toBe(409);
      expect((await lead(proofPath, { method: 'DELETE' })).status).toBe(409);
      expect((await lead(`${proofPath}/content`)).status).toBe(200);
    }
  }, 30_000);

  it('keeps a receipt with one payment of a subscription', async () => {
    const [lead, kofi] = [await person('Lead'), await person('Kofi')];
    const at = await team(lead, { Staff: kofi });
    const input = {
      name: 'Phones',
      category: 'Utilities',
      status: 'Active',
      cost: { amount: '250.00', currency: 'GHS' },
      cycle: 'Monthly',
      renewal: '2027-01-31',
      plan: 'Business',
      seats: 3,
    };
    const plan = await lead(`${at}/subscriptions`, { body: input });
    expect(plan.status).toBe(201);
    const id = String(plan.body.id);
    const payment = await lead(`${at}/subscriptions/${id}/payments`, {
      body: {
        date: '2026-12-20',
        amount: { amount: '250.00', currency: 'GHS' },
      },
      revision: 1,
    });
    expect(payment.status).toBe(201);
    const paymentId = String(payment.body.id);
    const file = Buffer.from('paid');
    const path = upload(at, 'subscription', id, 'Receipt.pdf', paymentId);
    expect((await kofi(path, { file })).status).toBe(403);
    expect((await lead(path, { file })).status).toBe(201);
    expect(await list(kofi, at, 'subscription', id)).toMatchObject({
      canAdd: true,
      canAddReceipt: false,
      entries: [{ paymentId, canRemove: false }],
    });
    // A payment of another subscription is refused.
    const other = await lead(`${at}/subscriptions`, {
      body: { ...input, name: 'Internet' },
    });
    expect(other.status).toBe(201);
    const wrong = upload(
      at,
      'subscription',
      String(other.body.id),
      'a.pdf',
      paymentId,
    );
    expect((await lead(wrong, { file })).status).toBe(404);
  });

  it('stores nothing twice when an answer is lost', async () => {
    const ama = await person('Ama');
    const { at, id } = await personal(ama);
    const file = Buffer.from('once only'.repeat(400));
    const key = randomUUID();
    const path = upload(at, 'tool', id, 'once-only.txt');
    donloft.loseAnswer = true;
    const lost = await ama(path, { file, key });
    expect(lost.status).toBe(503);
    expect(lost.body.code).toBe('ATTACHMENTS_BUSY');
    expect((await list(ama, at, 'tool', id)).entries).toEqual([]);
    const again = await ama(path, { file, key });
    expect(again.status).toBe(201);
    const repeat = await ama(path, { file, key });
    expect(repeat.body.id).toBe(again.body.id);
    expect((await list(ama, at, 'tool', id)).entries).toHaveLength(1);
    expect(
      donloft.live().filter(({ name }) => name.endsWith('-once-only.txt')),
    ).toHaveLength(1);
    // The same key can't stand for another file.
    const reused = await ama(path, { file: Buffer.from('other'), key });
    expect(reused.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('says why storage refused, and lets a full one be tried again later', async () => {
    const ama = await person('Ama');
    const { at, id } = await personal(ama);
    const file = Buffer.from('hello');
    const key = randomUUID();
    const path = upload(at, 'tool', id);
    try {
      donloft.refuse = { status: 413, code: 'quota_exceeded' };
      expect((await ama(path, { file, key })).body.code).toBe('STORAGE_FULL');
      donloft.refuse = { status: 403, code: 'app_not_connected' };
      expect((await ama(path, { file })).body.code).toBe('ATTACHMENTS_SETUP');
    } finally {
      donloft.refuse = undefined;
    }
    expect((await ama(path, { file, key })).body.code).toBe('UPLOAD_ENDED');
    expect((await ama(path, { file })).status).toBe(201);
  });

  it('says when a file is being checked for viruses, blocked or refused', async () => {
    const ama = await person('Ama');
    const { at, id } = await personal(ama);
    const path = upload(at, 'tool', id);
    const file = Buffer.from('hello');
    const { body } = await ama(path, { file });
    const content = `${at}/attachments/${String(body.id)}/content`;
    try {
      for (const [status, code, answer] of [
        [409, 'being_checked', 'FILE_CHECKING'],
        [409, 'file_blocked', 'FILE_BLOCKED'],
      ] as const) {
        donloft.refuse = { status, code };
        const opened = await ama(content);
        expect([opened.status, opened.body.code]).toEqual([409, answer]);
      }
      for (const code of ['disguised_program', 'archive_bomb']) {
        donloft.refuse = { status: 422, code };
        const added = await ama(path, { file });
        expect([added.status, added.body.code]).toEqual([409, 'FILE_REFUSED']);
      }
    } finally {
      donloft.refuse = undefined;
    }
    // Once the check has passed, the same file opens.
    expect((await ama(content)).status).toBe(200);
  });

  it('clears up files of deleted items and uploads that never finished', async () => {
    const ama = await person('Ama');
    const { at, id } = await personal(ama);
    const file = Buffer.from('left over');
    const path = upload(at, 'tool', id, 'left-over.txt');
    expect((await ama(path, { file })).status).toBe(201);
    donloft.loseAnswer = true;
    expect((await ama(path, { file })).status).toBe(503);
    const mine = () =>
      donloft.live().filter(({ name }) => name.endsWith('-left-over.txt'));
    expect(mine()).toHaveLength(2);
    const target = { targetId: id };
    // As if the lost upload was more than an hour ago.
    await prisma.workspaceAttachment.updateMany({
      where: { ...target, versionId: null },
      data: { createdAt: new Date(Date.now() - 2 * 3_600_000) },
    });
    await until(() => mine().length === 1);

    await ama(`${at}/archive`, {
      body: { action: 'archive', targets: [{ kind: 'tool', id, revision: 1 }] },
    });
    expect((await ama(path, { file })).body.code).toBe('IN_TRASH');
    const gone = await ama(`${at}/tools/${id}`, {
      method: 'DELETE',
      revision: 2,
    });
    expect(gone.status).toBe(204);
    await until(() => mine().length === 0);
    await until(
      async () =>
        (await prisma.workspaceAttachment.count({ where: target })) === 0,
    );
  }, 30_000);

  it('is off until every setting is there, and says so', async () => {
    const ama = await person('Ama');
    const { at, id } = await personal(ama);
    const files = await ama(`${at}/attachments?kind=tool&id=${id}`, {
      server: off,
    });
    expect(files.body).toMatchObject({ enabled: false, entries: [] });
    const refused = await ama(upload(at, 'tool', id), {
      file: Buffer.from('hello'),
      server: off,
    });
    expect(refused.status).toBe(503);
    expect(refused.body.code).toBe('ATTACHMENTS_OFF');
  });
});
