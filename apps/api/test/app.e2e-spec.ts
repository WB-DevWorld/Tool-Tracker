import { execFile, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import {
  createServer as createHttpServer,
  type IncomingHttpHeaders,
} from 'node:http';
import { promisify } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { SMTPServer } from 'smtp-server';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { startApi } from './start-api.js';

const run = promisify(execFile);
const seedDatabase = () =>
  run(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
  });

describe('compiled API against disposable PostgreSQL', () => {
  let child: ChildProcess;
  let base: string;
  let cookie = '';
  const email = `ci-${crypto.randomUUID()}@example.com`;
  const password = `test-${crypto.randomUUID()}-Aa1!`;

  // A local mail catcher: reminder emails go here.
  const mails: string[] = [];
  const smtp = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS', 'AUTH'],
    logger: false,
    onData(stream, _session, done) {
      let raw = '';
      stream.on('data', (chunk: Buffer) => (raw += chunk.toString('utf8')));
      stream.on('end', () => {
        mails.push(raw);
        done();
      });
    },
  });

  // A stand-in for Claude: Fill from text goes here.
  const asked: { headers: IncomingHttpHeaders; body: string }[] = [];
  let answer: { status: number; body: object } = { status: 500, body: {} };
  const claude = createHttpServer((request, response) => {
    let raw = '';
    request.on('data', (chunk: Buffer) => (raw += chunk.toString('utf8')));
    request.on('end', () => {
      asked.push({ headers: request.headers, body: raw });
      response
        .writeHead(answer.status, { 'content-type': 'application/json' })
        .end(JSON.stringify(answer.body));
    });
  });

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL)
      throw new Error(
        'TEST_DATABASE_URL must identify a disposable migrated database',
      );
    await new Promise<void>((resolve) => smtp.listen(0, '127.0.0.1', resolve));
    claude.listen(0, '127.0.0.1');
    await once(claude, 'listening');
    const claudeAddress = claude.address();
    if (!claudeAddress || typeof claudeAddress === 'string')
      throw new Error('No port');
    const claudePort = claudeAddress.port;
    const smtpAddress = smtp.server.address();
    if (!smtpAddress || typeof smtpAddress === 'string')
      throw new Error('No mail port');
    ({ base, child } = await startApi({
      NODE_ENV: 'production',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(smtpAddress.port),
      MAIL_FROM: 'Tool Tracker <reminders@example.com>',
      REMINDER_EMAIL_EVERY_MS: '1000',
      ANTHROPIC_API_KEY: 'test-key',
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${claudePort}/v1`,
    }));
  }, 30_000);

  afterAll(async () => {
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    await new Promise<void>((resolve) => smtp.close(() => resolve()));
    claude.close();
  });

  async function post(path: string, body: object, clientIp?: string) {
    const response = await fetch(`${base}/api/auth/${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: base,
        cookie,
        ...(clientIp ? { 'x-forwarded-for': clientIp } : {}),
      },
      body: JSON.stringify(body),
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length)
      cookie = cookies.map((value) => value.split(';')[0]).join('; ');
    return response;
  }

  it('reports health and denies anonymous protected access', async () => {
    expect(await (await fetch(`${base}/api/v1/health`)).json()).toMatchObject({
      status: 'ok',
    });
    const ready = await fetch(`${base}/api/v2/health`);
    expect(ready.status).toBe(200);
    expect(ready.headers.get('cache-control')).toBe('no-store');
    expect(await ready.json()).toEqual({
      status: 'ready',
      service: 'tooltrack-api',
    });
    expect((await fetch(`${base}/api/v1/session`)).status).toBe(401);
  });

  it('registers, persists a session, logs out and logs in', async () => {
    expect(
      (await post('sign-up/email', { email, password, name: 'CI user' })).ok,
    ).toBe(true);
    expect(cookie).not.toBe('');
    const session = await fetch(`${base}/api/v1/session`, {
      headers: { cookie },
    });
    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({
      authenticated: true,
      user: { email },
    });
    const revokedCookie = cookie;
    expect((await post('sign-out', {})).ok).toBe(true);
    expect(
      (
        await fetch(`${base}/api/v1/session`, {
          headers: { cookie: revokedCookie },
        })
      ).status,
    ).toBe(401);
    cookie = '';
    expect((await fetch(`${base}/api/v1/session`)).status).toBe(401);
    expect((await post('sign-in/email', { email, password })).ok).toBe(true);
    expect(
      (await fetch(`${base}/api/v1/session`, { headers: { cookie } })).status,
    ).toBe(200);
    const forbidden = await fetch(`${base}/api/auth/sign-out`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
        origin: 'https://evil.example',
      },
      body: '{}',
    });
    expect(forbidden.status).toBe(403);
    expect((await post('sign-out', {})).ok).toBe(true);
  });

  it('creates/lists tools and enforces ownership, validation and nullable updates across CRUD', async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const categories = await prisma.category.createManyAndReturn({
      data: [1, 2].map((index) => ({
        name: `CRUD ${index} ${crypto.randomUUID()}`,
        slug: `crud-${crypto.randomUUID()}`,
      })),
    });
    async function toolRequest(
      method: string,
      path: string,
      body?: object,
      sessionCookie = cookie,
    ) {
      return fetch(`${base}/api/v1/tools${path}`, {
        method,
        headers: {
          cookie: sessionCookie,
          origin: base,
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }
    try {
      expect(
        (
          await post('sign-up/email', {
            email: `owner-${crypto.randomUUID()}@example.com`,
            password,
            name: 'Owner',
          })
        ).ok,
      ).toBe(true);
      const ownerCookie = cookie;
      expect(
        (await fetch(`${base}/api/v1/categories`, { headers: { cookie } }))
          .status,
      ).toBe(200);
      const created = await toolRequest('POST', '', {
        name: ' Original ',
        description: 'Description',
        websiteUrl: 'https://example.com',
        accessType: 'FREE',
        categoryId: categories[0].id,
      });
      expect(created.status).toBe(201);
      const tool = (await created.json()) as { id: string; name: string };
      expect(tool.name).toBe('Original');
      expect(await (await toolRequest('GET', '')).json()).toContainEqual(
        expect.objectContaining({ id: tool.id }),
      );
      expect(
        await (await toolRequest('GET', `/${tool.id}`)).json(),
      ).toMatchObject({ id: tool.id, category: { id: categories[0].id } });

      expect(
        (
          await post('sign-up/email', {
            email: `other-${crypto.randomUUID()}@example.com`,
            password,
            name: 'Other user',
          })
        ).ok,
      ).toBe(true);
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        expect(
          (
            await toolRequest(
              method,
              `/${tool.id}`,
              method === 'PATCH' ? { name: 'Stolen' } : undefined,
            )
          ).status,
        ).toBe(404);
        expect(
          (
            await toolRequest(
              method,
              `/${tool.id}`,
              method === 'PATCH' ? { name: 'Stolen' } : undefined,
              '',
            )
          ).status,
        ).toBe(401);
      }
      expect(await (await toolRequest('GET', '')).json()).not.toContainEqual(
        expect.objectContaining({ id: tool.id }),
      );
      cookie = ownerCookie;
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        const body = method === 'PATCH' ? { name: 'Changed' } : undefined;
        expect((await toolRequest(method, '/invalid', body)).status).toBe(400);
        expect(
          (await toolRequest(method, `/${crypto.randomUUID()}`, body)).status,
        ).toBe(404);
      }
      for (const body of [
        { name: ' ' },
        { websiteUrl: 'javascript:alert(1)' },
        { accessType: null },
        { userId: 'other-user' },
        { categoryId: crypto.randomUUID() },
      ]) {
        expect((await toolRequest('PATCH', `/${tool.id}`, body)).status).toBe(
          400,
        );
      }
      const updated = await toolRequest('PATCH', `/${tool.id}`, {
        name: ' Updated ',
        description: null,
        websiteUrl: null,
        accessType: 'LICENSED',
        categoryId: categories[1].id,
      });
      expect(updated.status).toBe(200);
      expect(await updated.json()).toMatchObject({
        name: 'Updated',
        description: null,
        websiteUrl: null,
        accessType: 'LICENSED',
        category: { id: categories[1].id },
      });
      const partial = await toolRequest('PATCH', `/${tool.id}`, {
        description: ' New description ',
      });
      expect(await partial.json()).toMatchObject({
        name: 'Updated',
        description: 'New description',
        websiteUrl: null,
      });
      const deleted = await toolRequest('DELETE', `/${tool.id}`);
      expect(deleted.status).toBe(204);
      expect(await deleted.text()).toBe('');
      expect((await toolRequest('GET', `/${tool.id}`)).status).toBe(404);
      expect((await toolRequest('DELETE', `/${tool.id}`)).status).toBe(404);
      expect(await (await toolRequest('GET', '')).json()).not.toContainEqual(
        expect.objectContaining({ id: tool.id }),
      );
    } finally {
      const ids = categories.map((category) => category.id);
      await prisma.tool.deleteMany({ where: { categoryId: { in: ids } } });
      await prisma.category.deleteMany({ where: { id: { in: ids } } });
      await prisma.$disconnect();
    }
  }, 20_000);
  it('isolates collections and tools, validates links, and atomically cleans associations without deleting tools', async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const category = await prisma.category.create({
      data: {
        name: `Collections ${crypto.randomUUID()}`,
        slug: crypto.randomUUID(),
      },
    });
    const collectionIds: string[] = [];
    const toolIds: string[] = [];
    async function request(
      method: string,
      path: string,
      body?: object,
      sessionCookie = cookie,
    ) {
      return fetch(`${base}/api/v1${path}`, {
        method,
        headers: {
          cookie: sessionCookie,
          origin: base,
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }
    async function create(path: '/collections' | '/tools', body: object) {
      const response = await request('POST', path, body);
      expect(response.status).toBe(201);
      const record = (await response.json()) as {
        id: string;
        name: string;
        description: string | null;
      };
      (path === '/collections' ? collectionIds : toolIds).push(record.id);
      return record;
    }
    try {
      const registered = await post(
        'sign-up/email',
        {
          email: `collections-owner-${crypto.randomUUID()}@example.com`,
          password,
          name: 'Owner',
        },
        '192.0.2.10',
      );
      expect(
        registered.status,
        registered.ok ? undefined : await registered.text(),
      ).toBe(200);
      const owner = cookie;
      const collection = await create('/collections', {
        name: ' Development Stack ',
        description: ' Shared tools ',
      });
      expect(collection).toMatchObject({
        name: 'Development Stack',
        description: 'Shared tools',
        visibility: 'PRIVATE',
      });
      const second = await create('/collections', { name: 'AI Tools' });
      const tool = await create('/tools', {
        name: 'Editor',
        accessType: 'FREE',
        categoryId: category.id,
      });
      const path = `/collections/${collection.id}`;
      expect(
        await (await request('GET', '/collections')).json(),
      ).toContainEqual(expect.objectContaining({ id: collection.id }));
      expect(await (await request('GET', path)).json()).toMatchObject({
        id: collection.id,
      });
      const patch = await request('PATCH', path, {
        name: ' Renamed ',
        description: null,
      });
      expect(patch.status).toBe(200);
      expect(await patch.json()).toMatchObject({
        name: 'Renamed',
        description: null,
      });
      expect(
        await (
          await request('PATCH', path, { description: ' Trimmed ' })
        ).json(),
      ).toMatchObject({ name: 'Renamed', description: 'Trimmed' });
      expect((await request('PATCH', path, {})).status).toBe(200);

      for (const body of [
        {},
        { name: null },
        { name: ' ' },
        { name: 'x'.repeat(121) },
        { name: 'Valid', description: 'x'.repeat(1501) },
        { name: 'Valid', userId: 'attacker' },
      ]) {
        expect((await request('POST', '/collections', body)).status).toBe(400);
      }
      for (const body of [
        { name: null },
        { name: ' ' },
        { description: 5 },
        { id: crypto.randomUUID() },
        { updatedAt: new Date().toISOString() },
      ]) {
        expect((await request('PATCH', path, body)).status).toBe(400);
      }
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        const body = method === 'PATCH' ? { name: 'Changed' } : undefined;
        expect(
          (await request(method, '/collections/invalid', body)).status,
        ).toBe(400);
        expect(
          (await request(method, `/collections/${crypto.randomUUID()}`, body))
            .status,
        ).toBe(404);
        expect((await request(method, path, body, '')).status).toBe(401);
      }
      for (const body of [
        {},
        { toolId: 'invalid' },
        { toolId: tool.id, userId: 'attacker' },
      ]) {
        expect((await request('POST', `${path}/tools`, body)).status).toBe(400);
      }
      expect(
        (
          await request('POST', '/collections/invalid/tools', {
            toolId: tool.id,
          })
        ).status,
      ).toBe(400);
      expect((await request('DELETE', `${path}/tools/invalid`)).status).toBe(
        400,
      );
      expect(
        (
          await request('POST', `${path}/tools`, {
            toolId: crypto.randomUUID(),
          })
        ).status,
      ).toBe(404);

      expect(
        (await request('POST', `${path}/tools`, { toolId: tool.id })).status,
      ).toBe(201);
      expect(
        (await request('POST', `${path}/tools`, { toolId: tool.id })).status,
      ).toBe(409);
      expect(
        (
          await request('POST', `/collections/${second.id}/tools`, {
            toolId: tool.id,
          })
        ).status,
      ).toBe(201);
      expect(
        await prisma.toolCollectionLink.count({ where: { toolId: tool.id } }),
      ).toBe(2);
      expect(await (await request('GET', `${path}/tools`)).json()).toEqual([
        expect.objectContaining({
          id: tool.id,
          category: expect.objectContaining({ id: category.id }),
        }),
      ]);
      const unlinked = await request('DELETE', `${path}/tools/${tool.id}`);
      expect(unlinked.status).toBe(204);
      expect(await unlinked.text()).toBe('');
      expect((await request('DELETE', `${path}/tools/${tool.id}`)).status).toBe(
        404,
      );
      expect((await request('GET', `/tools/${tool.id}`)).status).toBe(200);
      expect(await (await request('GET', `${path}/tools`)).json()).toEqual([]);
      expect(
        (await request('POST', `${path}/tools`, { toolId: tool.id })).status,
      ).toBe(201);

      expect(
        (
          await post(
            'sign-up/email',
            {
              email: `collections-other-${crypto.randomUUID()}@example.com`,
              password,
              name: 'Other',
            },
            '192.0.2.11',
          )
        ).ok,
      ).toBe(true);
      const foreignTool = await create('/tools', {
        name: 'Private',
        accessType: 'FREE',
        categoryId: category.id,
      });
      const foreignCollection = await create('/collections', {
        name: 'Private collection',
      });
      expect(
        await (await request('GET', '/collections')).json(),
      ).not.toContainEqual(expect.objectContaining({ id: collection.id }));
      for (const [method, suffix, body] of [
        ['GET', '', undefined],
        ['PATCH', '', { name: 'Stolen' }],
        ['DELETE', '', undefined],
        ['GET', '/tools', undefined],
        ['POST', '/tools', { toolId: foreignTool.id }],
        ['DELETE', `/tools/${tool.id}`, undefined],
      ] as const) {
        expect((await request(method, `${path}${suffix}`, body)).status).toBe(
          404,
        );
      }
      cookie = owner;
      expect(
        (await request('POST', `${path}/tools`, { toolId: foreignTool.id }))
          .status,
      ).toBe(404);
      expect(
        (await request('DELETE', `${path}/tools/${foreignTool.id}`)).status,
      ).toBe(404);
      expect(
        (
          await request('POST', `/collections/${foreignCollection.id}/tools`, {
            toolId: tool.id,
          })
        ).status,
      ).toBe(404);
      // Even stale or invalid scalar links cannot expose another user's tool.
      await prisma.toolCollectionLink.createMany({
        data: [foreignTool.id, crypto.randomUUID()].map((toolId) => ({
          toolId,
          collectionId: collection.id,
        })),
      });
      expect(await (await request('GET', `${path}/tools`)).json()).toEqual([
        expect.objectContaining({ id: tool.id }),
      ]);

      const deleted = await request('DELETE', path);
      expect(deleted.status).toBe(204);
      expect(await deleted.text()).toBe('');
      expect(
        await prisma.toolCollectionLink.count({
          where: { collectionId: collection.id },
        }),
      ).toBe(0);
      expect((await request('GET', `/tools/${tool.id}`)).status).toBe(200);
      expect((await request('DELETE', `/tools/${tool.id}`)).status).toBe(204);
      expect(
        await prisma.toolCollectionLink.count({ where: { toolId: tool.id } }),
      ).toBe(0);
      expect((await request('GET', `/collections/${second.id}`)).status).toBe(
        200,
      );
      expect(
        await (await request('GET', `/collections/${second.id}/tools`)).json(),
      ).toEqual([]);

      // Both possible request orderings must leave no orphan links after deletion.
      for (const deleteTool of [false, true]) {
        const target = await create('/collections', {
          name: 'Concurrent collection',
        });
        const targetTool = await create('/tools', {
          name: 'Concurrent tool',
          accessType: 'FREE',
          categoryId: category.id,
        });
        const [add, remove] = await Promise.all([
          request('POST', `/collections/${target.id}/tools`, {
            toolId: targetTool.id,
          }),
          request(
            'DELETE',
            deleteTool
              ? `/tools/${targetTool.id}`
              : `/collections/${target.id}`,
          ),
        ]);
        expect([201, 404]).toContain(add.status);
        expect(remove.status).toBe(204);
        expect(
          await prisma.toolCollectionLink.count({
            where: { toolId: targetTool.id, collectionId: target.id },
          }),
        ).toBe(0);
      }
    } finally {
      await prisma.toolCollectionLink.deleteMany({
        where: { collectionId: { in: collectionIds } },
      });
      await prisma.collection.deleteMany({
        where: { id: { in: collectionIds } },
      });
      await prisma.tool.deleteMany({ where: { id: { in: toolIds } } });
      await prisma.category.delete({ where: { id: category.id } });
      await prisma.$disconnect();
    }
  }, 30_000);

  it('preserves existing collections and links when migrating visibility', async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const rollback = new Error('Roll back isolated migration fixture');
    const migration = (name: string) =>
      readFile(
        new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url),
        'utf8',
      );
    const [before, after] = await Promise.all([
      migration('20261116133000_add_collections_and_tool_links'),
      migration('20261123120000_add_collection_visibility'),
    ]);
    try {
      await expect(
        prisma.$transaction(async (tx) => {
          const schema = `migration_${crypto.randomUUID().replaceAll('-', '')}`;
          await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
          await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
          const apply = async (sql: string) => {
            for (const statement of sql.split(';').map((part) => part.trim())) {
              if (statement) await tx.$executeRawUnsafe(statement);
            }
          };
          await apply(before);
          const id = crypto.randomUUID();
          const toolId = crypto.randomUUID();
          await tx.$executeRaw`
            INSERT INTO collections (id, "userId", name, "updatedAt")
            VALUES (${id}::uuid, 'legacy-owner', 'Legacy collection', now())
          `;
          await tx.$executeRaw`
            INSERT INTO tool_collection_links (id, "collectionId", "toolId")
            VALUES (${crypto.randomUUID()}::uuid, ${id}::uuid, ${toolId}::uuid)
          `;
          await apply(after);
          expect(
            await tx.$queryRaw`
            SELECT c.name, c."userId", c.visibility::text, l."toolId", l."addedByUserId"
            FROM collections c JOIN tool_collection_links l ON l."collectionId" = c.id
            WHERE c.id = ${id}::uuid
          `,
          ).toEqual([
            {
              name: 'Legacy collection',
              userId: 'legacy-owner',
              visibility: 'PRIVATE',
              toolId,
              addedByUserId: null,
            },
          ]);
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('lets three signed-in users collaborate on public collections without sharing Tool ownership', async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const category = await prisma.category.create({
      data: {
        name: `Collaboration ${crypto.randomUUID()}`,
        slug: crypto.randomUUID(),
      },
    });
    const users: string[] = [];
    const emails: string[] = [];
    const collections: string[] = [];
    const discovery = '/public-collections';
    function request(
      actor: string,
      method: string,
      path: string,
      body?: object,
    ) {
      return fetch(`${base}/api/v1${path}`, {
        method,
        headers: {
          cookie: actor,
          origin: base,
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }
    async function create(actor: string, path: string, data: object) {
      const response = await request(actor, 'POST', path, data);
      expect(response.status).toBe(201);
      const record = (await response.json()) as { id: string };
      if (path === '/collections') collections.push(record.id);
      return record;
    }
    try {
      for (const [index, name] of [
        'Emmanuel',
        'Benjamin',
        'Contributor',
      ].entries()) {
        cookie = '';
        const email = `collaborator-${crypto.randomUUID()}@example.com`;
        emails.push(email);
        const registration = await post(
          'sign-up/email',
          { email, password, name },
          `192.0.2.${20 + index}`,
        );
        expect(registration.status).toBe(200);
        users.push(cookie);
      }
      const [owner, collaborator, contributor] = users;
      const saved = await Promise.all(
        users.map((actor, index) =>
          create(actor, '/tools', {
            name: ['Terminal', 'VS Code', 'Docker'][index],
            description: 'Private notes',
            websiteUrl: 'https://example.com/tool?token=private#notes',
            accessType: 'FREE',
            categoryId: category.id,
          }),
        ),
      );
      const collection = await create(owner, '/collections', {
        name: 'Development Tools',
      });
      const path = `/collections/${collection.id}`;
      const publicPath = `${discovery}/${collection.id}`;
      const linkPath = `${path}/tools`;

      for (const route of [discovery, publicPath, `${publicPath}/tools`]) {
        expect((await request('', 'GET', route)).status).toBe(401);
      }
      expect(await (await request(owner, 'GET', path)).json()).toMatchObject({
        visibility: 'PRIVATE',
        isOwner: true,
      });
      expect(
        await (await request(collaborator, 'GET', discovery)).json(),
      ).not.toContainEqual(expect.objectContaining({ id: collection.id }));
      expect((await request(owner, 'GET', publicPath)).status).toBe(404);
      expect((await request(owner, 'GET', `${publicPath}/tools`)).status).toBe(
        404,
      );
      for (const visibility of [null, 'public', 'SHARED', 1]) {
        expect(
          (await request(owner, 'PATCH', path, { visibility })).status,
        ).toBe(400);
        expect(
          (
            await request(owner, 'POST', '/collections', {
              name: 'Invalid',
              visibility,
            })
          ).status,
        ).toBe(400);
      }
      expect(
        (await request(owner, 'PATCH', path, { visibility: 'PUBLIC' })).status,
      ).toBe(200);
      expect(
        await (await request(collaborator, 'GET', '/collections')).json(),
      ).toEqual([]);
      expect(
        await (await request(collaborator, 'GET', discovery)).json(),
      ).toContainEqual(
        expect.objectContaining({
          id: collection.id,
          visibility: 'PUBLIC',
          isOwner: false,
          toolCount: 0,
        }),
      );
      for (const route of [path, publicPath]) {
        const response = await request(collaborator, 'GET', route);
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toContain('no-store');
        const body: unknown = await response.json();
        expect(body).toMatchObject({
          id: collection.id,
          visibility: 'PUBLIC',
          isOwner: false,
        });
        expect(body).not.toHaveProperty('userId');
      }
      expect(
        (
          await request(collaborator, 'PATCH', path, {
            name: 'Must not change',
            visibility: 'PRIVATE',
          })
        ).status,
      ).toBe(403);
      expect(await (await request(owner, 'GET', path)).json()).toMatchObject({
        name: 'Development Tools',
        visibility: 'PUBLIC',
      });
      // Public means readable and open to contributions, not editable by others.
      expect(
        (
          await request(collaborator, 'PATCH', path, {
            name: 'Developer Tools',
          })
        ).status,
      ).toBe(403);
      expect(
        await (
          await request(owner, 'PATCH', path, {
            name: 'Developer Tools',
            description: 'Shared development tools',
          })
        ).json(),
      ).toMatchObject({
        name: 'Developer Tools',
        description: 'Shared development tools',
      });
      expect(
        (await request(collaborator, 'POST', linkPath, { toolId: saved[0].id }))
          .status,
      ).toBe(404);
      // Others add tools only after the owner opens the collection to them.
      expect(
        (await request(collaborator, 'POST', linkPath, { toolId: saved[1].id }))
          .status,
      ).toBe(403);
      expect(
        (
          await request(collaborator, 'PATCH', path, {
            allowContributions: true,
          })
        ).status,
      ).toBe(403);
      for (const allowContributions of [null, 'yes', 1])
        expect(
          (await request(owner, 'PATCH', path, { allowContributions })).status,
        ).toBe(400);
      expect(
        await (
          await request(owner, 'PATCH', path, { allowContributions: true })
        ).json(),
      ).toMatchObject({ allowContributions: true, commentsEnabled: false });
      for (const [index, actor] of users.entries()) {
        expect(
          (await request(actor, 'POST', linkPath, { toolId: saved[index].id }))
            .status,
        ).toBe(201);
      }
      expect(
        (await request(collaborator, 'POST', linkPath, { toolId: saved[1].id }))
          .status,
      ).toBe(409);
      expect(
        await (await request(collaborator, 'GET', discovery)).json(),
      ).toContainEqual(
        expect.objectContaining({ id: collection.id, toolCount: 3 }),
      );
      for (const route of [linkPath, `${publicPath}/tools`]) {
        const response = await request(contributor, 'GET', route);
        expect(response.status).toBe(200);
        const items: unknown = await response.json();
        expect(items).toHaveLength(3);
        expect(items).toEqual(
          expect.arrayContaining(
            saved.map(({ id }, index) => ({
              id,
              name: ['Terminal', 'VS Code', 'Docker'][index],
              websiteUrl: 'https://example.com/tool',
              accessType: 'FREE',
              category: { name: category.name },
            })),
          ),
        );
      }
      const ownerTool = `/tools/${saved[0].id}`;
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        expect(
          (
            await request(
              collaborator,
              method,
              ownerTool,
              method === 'PATCH' ? { name: 'Stolen' } : undefined,
            )
          ).status,
        ).toBe(404);
      }
      // Only the owner removes tools, including ones other people added.
      for (const actor of [contributor, collaborator])
        expect(
          (await request(actor, 'DELETE', `${linkPath}/${saved[1].id}`)).status,
        ).toBe(403);
      expect(
        (await request(owner, 'DELETE', `${linkPath}/${saved[1].id}`)).status,
      ).toBe(204);
      expect(
        (await request(collaborator, 'GET', `/tools/${saved[1].id}`)).status,
      ).toBe(200);

      // Hold an uncommitted privatization until PostgreSQL confirms the link request is blocked.
      for (const [method, suffix, body] of [
        ['POST', '', { toolId: saved[1].id }],
        ['DELETE', `/${saved[2].id}`, undefined],
      ] as const) {
        expect(
          (await request(owner, 'PATCH', path, { visibility: 'PUBLIC' }))
            .status,
        ).toBe(200);
        let pending: Promise<Response> | undefined;
        await prisma.$transaction(async (tx) => {
          await tx.collection.update({
            where: { id: collection.id },
            data: { visibility: 'PRIVATE' },
          });
          pending = request(collaborator, method, `${linkPath}${suffix}`, body);
          let blocked = false;
          for (let attempt = 0; attempt < 100 && !blocked; attempt++) {
            const [result] = await tx.$queryRaw<{ blocked: boolean }[]>`
              SELECT EXISTS (
                SELECT FROM pg_locks
                WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
              ) AS blocked
            `;
            blocked = result.blocked;
            if (!blocked)
              await new Promise((resolve) => setTimeout(resolve, 20));
          }
          expect(blocked).toBe(true);
        });
        expect((await pending)?.status).toBe(404);
      }
      expect(
        await (await request(contributor, 'GET', discovery)).json(),
      ).not.toContainEqual(expect.objectContaining({ id: collection.id }));
      for (const route of [path, linkPath, publicPath, `${publicPath}/tools`]) {
        expect((await request(contributor, 'GET', route)).status).toBe(404);
      }
      expect(
        (await request(contributor, 'PATCH', path, { name: 'Revoked' })).status,
      ).toBe(404);
      expect((await request(contributor, 'DELETE', path)).status).toBe(404);
      const privateTools: unknown = await (
        await request(owner, 'GET', linkPath)
      ).json();
      expect(privateTools).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: saved[0].id,
            description: 'Private notes',
          }),
          {
            id: saved[2].id,
            name: 'Docker',
            websiteUrl: 'https://example.com/tool',
            accessType: 'FREE',
            category: { name: category.name },
          },
        ]),
      );
      expect(privateTools).toHaveLength(2);
      expect(
        (await request(owner, 'PATCH', path, { visibility: 'PUBLIC' })).status,
      ).toBe(200);
      expect((await request(collaborator, 'DELETE', path)).status).toBe(403);
      expect((await request(owner, 'GET', path)).status).toBe(200);
      expect((await request(owner, 'DELETE', path)).status).toBe(204);
      expect(
        await prisma.toolCollectionLink.count({
          where: { collectionId: collection.id },
        }),
      ).toBe(0);
      expect((await request(owner, 'GET', path)).status).toBe(404);
      for (const [index, actor] of users.entries()) {
        expect(
          (await request(actor, 'GET', `/tools/${saved[index].id}`)).status,
        ).toBe(200);
      }
      const publicAtCreation = await create(owner, '/collections', {
        name: 'Published',
        visibility: 'PUBLIC',
      });
      expect(
        (
          await request(
            contributor,
            'GET',
            `${discovery}/${publicAtCreation.id}`,
          )
        ).status,
      ).toBe(200);
    } finally {
      await prisma.toolCollectionLink.deleteMany({
        where: { collectionId: { in: collections } },
      });
      await prisma.collection.deleteMany({
        where: { id: { in: collections } },
      });
      await prisma.tool.deleteMany({ where: { categoryId: category.id } });
      await prisma.category.delete({ where: { id: category.id } });
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
      await prisma.$disconnect();
    }
  }, 30_000);
  it('lets the owner switch comments on a public collection and moderate them', async () => {
    const users: string[] = [];
    for (const [name, ip] of [
      ['Curator', '192.0.2.54'],
      ['Reader', '192.0.2.55'],
    ]) {
      cookie = '';
      const response = await post(
        'sign-up/email',
        {
          email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
          password,
          name,
        },
        ip,
      );
      expect(response.status).toBe(200);
      users.push(cookie);
    }
    const [owner, reader] = users;
    const call = (actor: string, method: string, path: string, body?: object) =>
      fetch(`${base}/api/v1${path}`, {
        method,
        headers: {
          cookie: actor,
          origin: base,
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const created = await call(owner, 'POST', '/collections', {
      name: 'Discussed',
      visibility: 'PUBLIC',
    });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const comments = `/collections/${id}/comments`;
    try {
      expect(await (await call(reader, 'GET', comments)).json()).toEqual({
        enabled: false,
        comments: [],
      });
      expect(
        (await call(reader, 'POST', comments, { body: 'Hello' })).status,
      ).toBe(403);
      const own = await call(owner, 'POST', comments, { body: ' Owner note ' });
      expect(own.status).toBe(201);
      expect(
        (
          await call(owner, 'PATCH', `/collections/${id}`, {
            commentsEnabled: true,
          })
        ).status,
      ).toBe(200);
      for (const body of [
        { body: '' },
        { body: 'x'.repeat(2001) },
        { text: 'Hi' },
      ])
        expect((await call(reader, 'POST', comments, body)).status).toBe(400);
      const posted = await call(reader, 'POST', comments, {
        body: 'Useful list',
      });
      expect(posted.status).toBe(201);
      const readerComment = (await posted.json()) as Record<string, unknown>;
      expect(readerComment).toMatchObject({
        authorName: 'Reader',
        body: 'Useful list',
        isAuthor: true,
        canDelete: true,
      });
      expect(readerComment).not.toHaveProperty('userId');
      const listed = (await (await call(reader, 'GET', comments)).json()) as {
        enabled: boolean;
        comments: { id: string; body: string; canDelete: boolean }[];
      };
      expect(listed.enabled).toBe(true);
      expect(
        listed.comments.map(({ body, canDelete }) => [body, canDelete]),
      ).toEqual([
        ['Owner note', false],
        ['Useful list', true],
      ]);
      const ownerComment = listed.comments[0].id;
      expect(
        (await call(reader, 'DELETE', `${comments}/${ownerComment}`)).status,
      ).toBe(403);
      expect(
        (await call(owner, 'DELETE', `${comments}/${String(readerComment.id)}`))
          .status,
      ).toBe(204);
      expect(
        (
          await call(owner, 'PATCH', `/collections/${id}`, {
            visibility: 'PRIVATE',
          })
        ).status,
      ).toBe(200);
      expect((await call(reader, 'GET', comments)).status).toBe(404);
      expect(
        (await call(reader, 'POST', comments, { body: 'Late' })).status,
      ).toBe(404);
    } finally {
      expect((await call(owner, 'DELETE', `/collections/${id}`)).status).toBe(
        204,
      );
    }
  });

  it('keeps existing public collections open to contributions after the settings migration', async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const rollback = new Error('Roll back isolated migration fixture');
    const migrations = await Promise.all(
      [
        '20261116133000_add_collections_and_tool_links',
        '20261123120000_add_collection_visibility',
        '20261217200000_add_collection_settings_and_comments',
      ].map((name) =>
        readFile(
          new URL(
            `../prisma/migrations/${name}/migration.sql`,
            import.meta.url,
          ),
          'utf8',
        ),
      ),
    );
    try {
      await expect(
        prisma.$transaction(async (tx) => {
          const schema = `migration_${crypto.randomUUID().replaceAll('-', '')}`;
          await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
          await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
          const apply = async (sql: string) => {
            for (const statement of sql.split(';').map((part) => part.trim()))
              if (statement) await tx.$executeRawUnsafe(statement);
          };
          await apply(migrations[0]);
          await apply(migrations[1]);
          await tx.$executeRawUnsafe(`
            INSERT INTO collections (id, "userId", name, visibility, "updatedAt") VALUES
              ('${crypto.randomUUID()}', 'legacy', 'Open', 'PUBLIC', now()),
              ('${crypto.randomUUID()}', 'legacy', 'Closed', 'PRIVATE', now())
          `);
          await apply(migrations[2]);
          expect(
            await tx.$queryRawUnsafe(
              'SELECT name, "allowContributions", "commentsEnabled" FROM collections ORDER BY name',
            ),
          ).toEqual([
            {
              name: 'Closed',
              allowContributions: false,
              commentsEnabled: false,
            },
            { name: 'Open', allowContributions: true, commentsEnabled: false },
          ]);
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('migrates an existing tool and category without adding associations', async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const migration = (name: string) =>
      readFile(
        new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url),
        'utf8',
      );
    const [before, after] = await Promise.all([
      migration('20261113132308_init_tools'),
      migration('20261123130000_add_tool_tags'),
    ]);
    const rollback = new Error('Roll back isolated migration fixture');
    try {
      await expect(
        prisma.$transaction(async (tx) => {
          const schema = `tag_migration_${crypto.randomUUID().replaceAll('-', '')}`;
          await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
          await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
          async function apply(sql: string) {
            for (const statement of sql.split(';').map((part) => part.trim())) {
              if (statement) await tx.$executeRawUnsafe(statement);
            }
          }
          await apply(before);
          const toolId = crypto.randomUUID();
          const categoryId = crypto.randomUUID();
          await tx.$executeRaw`
          INSERT INTO categories (id, name, slug, "updatedAt")
          VALUES (${categoryId}::uuid, 'Legacy category', 'legacy-category', now())
        `;
          await tx.$executeRaw`
          INSERT INTO tools (id, "userId", name, "accessType", "categoryId", "updatedAt")
          VALUES (${toolId}::uuid, 'legacy-owner', 'Legacy tool', 'FREE', ${categoryId}::uuid, now())
        `;
          await apply(after);
          expect(
            await tx.$queryRaw`
          SELECT t.id, t."userId", c.name AS category, l."tagId"
          FROM tools t JOIN categories c ON t."categoryId" = c.id
          LEFT JOIN tool_tags l ON l."toolId" = t.id
          WHERE t.id = ${toolId}::uuid
        `,
          ).toEqual([
            {
              id: toolId,
              userId: 'legacy-owner',
              category: 'Legacy category',
              tagId: null,
            },
          ]);
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await prisma.$disconnect();
    }
  });

  it("pages through every owned tool with search filters and never shows another user's tools", async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const category = await prisma.category.create({
      data: {
        name: `Search ${crypto.randomUUID()}`,
        slug: crypto.randomUUID(),
      },
    });
    const search = (query: string, actor = cookie) =>
      fetch(`${base}/api/v1/tools/search${query}`, {
        headers: { cookie: actor, origin: base },
      });
    let owner = '';
    try {
      for (const name of ['Searcher', 'Stranger']) {
        cookie = '';
        expect(
          (
            await post(
              'sign-up/email',
              {
                email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
                password,
                name,
              },
              name === 'Searcher' ? '192.0.2.50' : '192.0.2.51',
            )
          ).ok,
        ).toBe(true);
        if (name === 'Searcher') owner = cookie;
      }
      const stranger = cookie;
      const names = Array.from({ length: 105 }, (_, i) => `Tool ${i}`);
      const all = [...names, 'Hidden Spreadsheet'];
      for (let i = 0; i < all.length; i += 10)
        await Promise.all(
          all.slice(i, i + 10).map(async (name) => {
            const response = await fetch(`${base}/api/v1/tools`, {
              method: 'POST',
              headers: {
                cookie: owner,
                origin: base,
                'content-type': 'application/json',
              },
              body: JSON.stringify({
                name,
                description:
                  name === 'Tool 0' ? 'The oldest spreadsheet' : null,
                accessType: name === 'Tool 0' ? 'LICENSED' : 'FREE',
                categoryId: category.id,
              }),
            });
            expect(response.status).toBe(201);
          }),
        );
      expect((await search('', '')).status).toBe(401);
      for (const bad of [
        '?limit=0',
        '?limit=201',
        '?cursor=x',
        '?tagIds=nope',
        '?accessType=PAID',
        '?other=1',
      ])
        expect((await search(bad, owner)).status).toBe(400);

      // Walk every page: all 106 tools appear once, including those beyond the newest 100.
      const seen: string[] = [];
      let next: string | null = '';
      do {
        const response = await search(
          `?limit=40${next ? `&cursor=${next}` : ''}`,
          owner,
        );
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toContain('no-store');
        const page = (await response.json()) as {
          items: { name: string }[];
          total: number;
          nextCursor: string | null;
        };
        expect(page.total).toBe(106);
        seen.push(...page.items.map((item) => item.name));
        next = page.nextCursor;
      } while (next);
      expect(seen).toHaveLength(106);
      expect(new Set(seen).size).toBe(106);
      expect(seen).toContain('Tool 0');

      const oldest = (await (
        await search('?q=SPREADSHEET&accessType=LICENSED', owner)
      ).json()) as { items: { name: string }[]; total: number };
      expect(oldest).toMatchObject({ total: 1, nextCursor: null });
      expect(oldest.items.map((item) => item.name)).toEqual(['Tool 0']);
      expect(
        await (await search('?q=spreadsheet', stranger)).json(),
      ).toMatchObject({ items: [], total: 0, nextCursor: null });
    } finally {
      await prisma.tool.deleteMany({ where: { categoryId: category.id } });
      await prisma.category.delete({ where: { id: category.id } });
      await prisma.$disconnect();
    }
  }, 60_000);

  it('keeps v2 workspace tools private, idempotent and revision checked', async () => {
    const users: string[] = [];
    for (const [name, ip] of [
      ['Keeper', '192.0.2.52'],
      ['Outsider', '192.0.2.53'],
    ]) {
      cookie = '';
      const response = await post(
        'sign-up/email',
        {
          email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
          password,
          name,
        },
        ip,
      );
      expect(response.ok).toBe(true);
      users.push(cookie);
    }
    const [keeper, outsider] = users;
    const v2 = (
      path: string,
      actor: string,
      init: {
        method?: string;
        body?: object;
        headers?: Record<string, string>;
      } = {},
    ) =>
      fetch(`${base}/api/v2/workspaces${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          ...(actor ? { cookie: actor } : {}),
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...init.headers,
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });

    const anonymous = await v2('', '');
    expect(anonymous.status).toBe(401);

    const listed = await v2('', keeper);
    expect(listed.status).toBe(200);
    expect(listed.headers.get('cache-control')).toBe('private, no-store');
    const { entries } = (await listed.json()) as {
      entries: { id: string; kind: string }[];
    };
    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('personal');
    const again: unknown = await (await v2('', keeper)).json();
    expect(again).toEqual({ entries });
    const workspace = entries[0].id;

    const tool = {
      name: 'Studio calendar',
      category: 'Scheduling',
      department: 'Operations',
      access: 'Subscription',
      status: 'Active',
    };
    const noKey = await v2(`/${workspace}/tools`, keeper, {
      method: 'POST',
      body: tool,
    });
    expect(noKey.status).toBe(400);
    expect(noKey.headers.get('content-type')).toContain(
      'application/problem+json',
    );
    expect(((await noKey.json()) as { code: string }).code).toBe(
      'IDEMPOTENCY_KEY_REQUIRED',
    );

    const invalid = await v2(`/${workspace}/tools`, keeper, {
      method: 'POST',
      body: { ...tool, access: 'Paid', extra: 1 },
      headers: { 'idempotency-key': crypto.randomUUID() },
    });
    expect(invalid.status).toBe(422);

    const key = crypto.randomUUID();
    const created = await v2(`/${workspace}/tools`, keeper, {
      method: 'POST',
      body: tool,
      headers: { 'idempotency-key': key },
    });
    expect(created.status).toBe(201);
    expect(created.headers.get('etag')).toBe('"1"');
    const first = (await created.json()) as { id: string; revision: number };
    expect(first).toMatchObject({ ...tool, revision: 1, archivedAt: null });
    expect(first).toMatchObject({ departments: ['Operations'] });
    const several = (await (
      await v2(`/${workspace}/tools`, keeper, {
        method: 'POST',
        body: {
          ...tool,
          department: undefined,
          departments: [' IT ', 'Ops', 'IT'],
        },
        headers: { 'idempotency-key': crypto.randomUUID() },
      })
    ).json()) as Record<string, unknown>;
    expect(several).toMatchObject({
      department: 'IT',
      departments: ['IT', 'Ops'],
    });

    const replay = await v2(`/${workspace}/tools`, keeper, {
      method: 'POST',
      body: tool,
      headers: { 'idempotency-key': key },
    });
    expect(((await replay.json()) as { id: string }).id).toBe(first.id);
    const reused = await v2(`/${workspace}/tools`, keeper, {
      method: 'POST',
      body: { ...tool, name: 'Different' },
      headers: { 'idempotency-key': key },
    });
    expect(reused.status).toBe(409);

    const path = `/${workspace}/tools/${first.id}`;
    const changed = {
      ...tool,
      name: 'Studio calendar Pro',
      department: undefined,
    };
    expect(
      (await v2(path, keeper, { method: 'PUT', body: changed })).status,
    ).toBe(428);
    expect(
      (
        await v2(path, keeper, {
          method: 'PUT',
          body: changed,
          headers: { 'if-match': '"7"' },
        })
      ).status,
    ).toBe(412);
    const updated = await v2(path, keeper, {
      method: 'PUT',
      body: changed,
      headers: { 'if-match': '"1"' },
    });
    expect(updated.status).toBe(200);
    expect(updated.headers.get('etag')).toBe('"2"');
    const body = (await updated.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ name: 'Studio calendar Pro', revision: 2 });
    expect(body).not.toHaveProperty('department');
    expect(body.departments).toEqual([]);

    const page = (await (
      await v2(`/${workspace}/tools?q=pro&access=Subscription`, keeper)
    ).json()) as { entries: { id: string }[] };
    expect(page.entries.map(({ id }) => id)).toEqual([first.id]);
    expect((await v2(`/${workspace}/tools?unknown=true`, keeper)).status).toBe(
      400,
    );

    for (const response of [
      await v2(`/${workspace}/tools`, outsider),
      await v2(path, outsider),
      await v2(`/${crypto.randomUUID()}/tools`, outsider),
      await v2('/not-a-uuid/tools', outsider),
    ])
      expect(response.status).toBe(404);
    const theirs = (await (await v2('', outsider)).json()) as {
      entries: { id: string }[];
    };
    expect(theirs.entries.map(({ id }) => id)).not.toContain(workspace);
  });

  it('records v2 subscriptions with exact money, real dates and workspace-only tools', async () => {
    cookie = '';
    expect(
      (
        await post(
          'sign-up/email',
          {
            email: `payer-${crypto.randomUUID()}@example.com`,
            password,
            name: 'Payer',
          },
          '192.0.2.56',
        )
      ).ok,
    ).toBe(true);
    const payer = cookie;
    const v2 = (
      path: string,
      init: {
        method?: string;
        body?: object;
        headers?: Record<string, string>;
      } = {},
    ) =>
      fetch(`${base}/api/v2/workspaces${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: payer,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...init.headers,
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
    const create = (path: string, body: object) =>
      v2(path, {
        method: 'POST',
        body,
        headers: { 'idempotency-key': crypto.randomUUID() },
      });
    const {
      entries: [workspace],
    } = (await (await v2('')).json()) as { entries: { id: string }[] };
    const base2 = `/${workspace.id}`;
    const tool = (await (
      await create(`${base2}/tools`, {
        name: 'Dispatch app',
        category: 'Utilities',
        access: 'Subscription',
        status: 'Active',
      })
    ).json()) as { id: string };
    const phone = {
      name: 'Dispatch phone service',
      category: 'Utilities',
      department: 'Operations',
      toolId: null,
      status: 'Active',
      cost: { amount: '250.00', currency: 'GHS' },
      cycle: 'Monthly',
      renewal: '2027-01-31',
      plan: 'Business',
      seats: 3,
    };
    const created = await create(`${base2}/subscriptions`, phone);
    expect(created.status).toBe(201);
    expect(created.headers.get('etag')).toBe('"1"');
    const subscription = (await created.json()) as { id: string };
    expect(subscription).toMatchObject({
      ...phone,
      anchorDay: 31,
      revision: 1,
    });

    for (const invalid of [
      { ...phone, cost: { amount: '250.001', currency: 'GHS' } },
      { ...phone, cost: { amount: '-1', currency: 'GHS' } },
      { ...phone, cost: { amount: '1', currency: 'ZZZ' } },
      { ...phone, renewal: '2027-02-30' },
      { ...phone, seats: 0 },
      { ...phone, toolId: crypto.randomUUID() },
      { ...phone, cycle: 'Daily' },
    ])
      expect((await create(`${base2}/subscriptions`, invalid)).status).toBe(
        422,
      );

    const yen = (await (
      await create(`${base2}/subscriptions`, {
        ...phone,
        name: 'Design suite',
        toolId: tool.id,
        cost: { amount: '1200', currency: 'JPY' },
        cycle: 'Yearly',
        renewal: '2027-06-15',
      })
    ).json()) as { id: string; cost: { amount: string }; toolId: string };
    expect(yen.cost.amount).toBe('1200');
    expect(yen.toolId).toBe(tool.id);

    const ids = async (query: string) =>
      (
        (await (await v2(`${base2}/subscriptions${query}`)).json()) as {
          entries: { id: string }[];
        }
      ).entries.map(({ id }) => id);
    expect(await ids('?dueBy=2027-02-01')).toEqual([subscription.id]);
    expect(await ids('?currency=JPY')).toEqual([yen.id]);
    expect(await ids(`?toolId=${tool.id}`)).toEqual([yen.id]);
    expect(await ids('?q=business&sort=name')).toEqual([
      yen.id,
      subscription.id,
    ]);
    expect((await v2(`${base2}/subscriptions?dueBy=2027-02-30`)).status).toBe(
      400,
    );

    const path = `${base2}/subscriptions/${subscription.id}`;
    const moved = await v2(path, {
      method: 'PUT',
      body: { ...phone, renewal: '2027-03-15', status: 'Paused' },
      headers: { 'if-match': '"1"' },
    });
    expect(moved.status).toBe(200);
    expect(await moved.json()).toMatchObject({
      revision: 2,
      anchorDay: 15,
      status: 'Paused',
    });
    expect(
      (
        await v2(path, {
          method: 'PUT',
          body: phone,
          headers: { 'if-match': '"1"' },
        })
      ).status,
    ).toBe(412);

    cookie = '';
    await post(
      'sign-up/email',
      {
        email: `onlooker-${crypto.randomUUID()}@example.com`,
        password,
        name: 'Onlooker',
      },
      '192.0.2.57',
    );
    const onlooker = await fetch(`${base}/api/v2/workspaces${path}`, {
      headers: { origin: base, cookie },
    });
    expect(onlooker.status).toBe(404);
  });

  it('records payments, reversals and renewals against the subscription revision', async () => {
    cookie = '';
    expect(
      (
        await post(
          'sign-up/email',
          {
            email: `treasurer-${crypto.randomUUID()}@example.com`,
            password,
            name: 'Treasurer',
          },
          '192.0.2.58',
        )
      ).ok,
    ).toBe(true);
    const actor = cookie;
    const call = async (
      path: string,
      init: { method?: string; body?: object; revision?: number } = {},
    ) => {
      const response = await fetch(`${base}/api/v2/workspaces${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body
            ? {
                'content-type': 'application/json',
                'idempotency-key': crypto.randomUUID(),
              }
            : {}),
          ...(init.revision ? { 'if-match': `"${init.revision}"` } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      return {
        status: response.status,
        body: (await response.json()) as Record<string, unknown>,
      };
    };
    const {
      body: { entries },
    } = await call('');
    const workspace = (entries as { id: string }[])[0].id;
    const created = await call(`/${workspace}/subscriptions`, {
      method: 'POST',
      body: {
        name: 'Dispatch phone service',
        category: 'Utilities',
        status: 'Active',
        cost: { amount: '250.00', currency: 'GHS' },
        cycle: 'Monthly',
        renewal: '2027-01-31',
        plan: 'Business',
        seats: 3,
      },
    });
    expect(created.status).toBe(201);
    const path = `/${workspace}/subscriptions/${String(created.body.id)}`;
    const payment = {
      date: '2027-01-30',
      amount: { amount: '250.00', currency: 'GHS' },
      note: 'Receipt entered by branch manager',
    };

    expect(
      (await call(`${path}/payments`, { method: 'POST', body: payment }))
        .status,
    ).toBe(428);
    const renewal = await call(`${path}/renewals`, {
      method: 'POST',
      body: { expectedDue: '2027-01-31', payment },
      revision: 1,
    });
    expect(renewal.status).toBe(201);
    expect(renewal.body).toMatchObject({
      due: '2027-01-31',
      nextDue: '2027-02-28',
      expected: { amount: '250.00', currency: 'GHS' },
    });
    expect(
      (
        await call(`${path}/renewals`, {
          method: 'POST',
          body: { expectedDue: '2027-01-31' },
          revision: 2,
        })
      ).status,
    ).toBe(409);
    const second = await call(`${path}/renewals`, {
      method: 'POST',
      body: { expectedDue: '2027-02-28' },
      revision: 2,
    });
    expect(second.body).toMatchObject({
      due: '2027-02-28',
      nextDue: '2027-03-31',
    });
    expect(second.body).not.toHaveProperty('paymentId');
    expect((await call(path)).body).toMatchObject({
      renewal: '2027-03-31',
      anchorDay: 31,
      revision: 3,
    });

    const extra = await call(`${path}/payments`, {
      method: 'POST',
      body: {
        date: '2027-02-02',
        amount: { amount: '20.00', currency: 'GHS' },
      },
      revision: 3,
    });
    expect(extra.status).toBe(201);
    expect(
      (
        await call(`${path}/payments`, {
          method: 'POST',
          body: {
            date: '2027-02-02',
            amount: { amount: '20.00', currency: 'GHS' },
          },
          revision: 3,
        })
      ).status,
    ).toBe(412);
    const reversal = await call(
      `${path}/payments/${String(extra.body.id)}/reversals`,
      {
        method: 'POST',
        body: { date: '2027-02-03', reason: 'Entered twice' },
        revision: 4,
      },
    );
    expect(reversal.status).toBe(201);
    expect(reversal.body).toMatchObject({
      reversesId: extra.body.id,
      amount: { amount: '20.00', currency: 'GHS' },
      note: 'Entered twice',
    });
    expect(
      (
        await call(`${path}/payments/${String(extra.body.id)}/reversals`, {
          method: 'POST',
          body: { date: '2027-02-03', reason: 'Again' },
          revision: 5,
        })
      ).status,
    ).toBe(409);
    const history = (await call(`${path}/payments?limit=2`)).body as {
      entries: { id: string }[];
      nextCursor?: string;
    };
    expect(history.entries.map(({ id }) => id)).toEqual([
      reversal.body.id,
      extra.body.id,
    ]);
    const rest = (await call(`${path}/payments?cursor=${history.nextCursor}`))
      .body as {
      entries: { renewalId?: string }[];
    };
    expect(rest.entries).toEqual([
      expect.objectContaining({ renewalId: renewal.body.id }),
    ]);
    expect(
      ((await call(`${path}/renewals`)).body.entries as unknown[]).length,
    ).toBe(2);

    // Every line has its own place, the one made by a renewal included.
    const lines = (await call(`${path}/payments`)).body.entries as {
      sequence: number;
    }[];
    expect(lines.map(({ sequence }) => sequence)).toEqual([3, 2, 1]);

    // A ledger holds one currency, however the payment arrives.
    const dollars = { ...payment, amount: { amount: '5.00', currency: 'USD' } };
    for (const [to, body, pointer] of [
      ['payments', dollars, '/amount/currency'],
      [
        'renewals',
        { expectedDue: '2027-03-31', payment: dollars },
        '/payment/amount/currency',
      ],
    ] as const) {
      const refused = await call(`${path}/${to}`, {
        method: 'POST',
        body,
        revision: 5,
      });
      expect(refused.status).toBe(422);
      expect(refused.body.errors).toEqual([{ pointer, code: 'otherCurrency' }]);
    }
    expect((await call(path)).body).toMatchObject({
      renewal: '2027-03-31',
      revision: 5,
    });
  });

  it('gives payments saved without a place in the ledger their own', async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const rollback = new Error('Roll back isolated migration fixture');
    const migration = await readFile(
      new URL(
        '../prisma/migrations/20261228100000_unique_subscription_payment_order/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    try {
      await expect(
        prisma.$transaction(async (tx) => {
          const schema = `migration_${crypto.randomUUID().replaceAll('-', '')}`;
          await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
          await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
          await tx.$executeRawUnsafe(`
            CREATE TABLE subscription_payments (
              id text PRIMARY KEY, "subscriptionId" text NOT NULL,
              sequence integer NOT NULL, "createdAt" timestamp NOT NULL)
          `);
          await tx.$executeRawUnsafe(`
            INSERT INTO subscription_payments VALUES
              ('a1', 'renewed twice', 0, '2026-12-01'),
              ('a2', 'renewed twice', 0, '2026-12-03'),
              ('a3', 'renewed twice', 1, '2026-12-02'),
              ('b1', 'renewed last', 1, '2026-12-01'),
              ('b2', 'renewed last', 0, '2026-12-02'),
              ('c1', 'numbered', 1, '2026-12-02'),
              ('c2', 'numbered', 3, '2026-12-01')
          `);
          for (const statement of migration.split(';'))
            if (statement.trim()) await tx.$executeRawUnsafe(statement);
          expect(
            await tx.$queryRawUnsafe(
              'SELECT id, sequence FROM subscription_payments ORDER BY id',
            ),
          ).toEqual([
            { id: 'a1', sequence: 1 },
            { id: 'a2', sequence: 3 },
            { id: 'a3', sequence: 2 },
            { id: 'b1', sequence: 1 },
            { id: 'b2', sequence: 2 },
            { id: 'c1', sequence: 1 },
            { id: 'c2', sequence: 3 },
          ]);
          // The version before this one still writes 0 after a rollback.
          await tx.$executeRawUnsafe(`
            INSERT INTO subscription_payments VALUES
              ('d1', 'numbered', 0, '2026-12-04'),
              ('d2', 'numbered', 0, '2026-12-05')
          `);
          await tx.$executeRawUnsafe('SAVEPOINT taken');
          await expect(
            tx.$executeRawUnsafe(`
              INSERT INTO subscription_payments VALUES
                ('d3', 'numbered', 3, '2026-12-06')
            `),
          ).rejects.toThrow();
          await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT taken');
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('refuses text the database cannot store, wherever it is sent', async () => {
    const list = await fetch(`${base}/api/v2/workspaces`, {
      headers: { cookie },
    });
    const { entries } = (await list.json()) as { entries: { id: string }[] };
    const tools = `${base}/api/v2/workspaces/${entries[0].id}/tools`;
    const send = (tool: object) =>
      fetch(tools, {
        method: 'POST',
        headers: {
          origin: base,
          cookie,
          'content-type': 'application/json',
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          category: 'Design',
          access: 'Free',
          status: 'Active',
          ...tool,
        }),
      });
    const refused = await send({ name: 'Zero\0character' });
    expect(refused.status).toBe(422);
    expect(refused.headers.get('content-type')).toContain('problem+json');
    expect(await refused.json()).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ pointer: '/name', code: 'character' }],
    });
    expect((await send({ name: 'Café ☕ 👩🏾‍💻' })).status).toBe(201);
    const search = await fetch(`${tools}?q=a%00b`, { headers: { cookie } });
    expect(search.status).toBe(400);
    const signUp = await post(
      'sign-up/email',
      {
        email: `zero-${crypto.randomUUID()}@example.com`,
        password,
        name: 'Zero\0character',
      },
      '192.0.2.59',
    );
    expect(signUp.status).toBeLessThan(500);
  });

  it('settles periods with partial payments, waivers and reversals like the tracker', async () => {
    cookie = '';
    expect(
      (
        await post(
          'sign-up/email',
          {
            email: `settler-${crypto.randomUUID()}@example.com`,
            password,
            name: 'Settler',
          },
          '192.0.2.64',
        )
      ).ok,
    ).toBe(true);
    const actor = cookie;
    const call = async (
      path: string,
      init: { method?: string; body?: object; revision?: number } = {},
    ) => {
      const response = await fetch(`${base}/api/v2/workspaces${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body
            ? {
                'content-type': 'application/json',
                'idempotency-key': crypto.randomUUID(),
              }
            : {}),
          ...(init.revision ? { 'if-match': `"${init.revision}"` } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      return {
        status: response.status,
        body: (await response.json()) as Record<string, unknown>,
      };
    };
    const {
      body: { entries },
    } = await call('');
    const workspace = (entries as { id: string }[])[0].id;
    const plan = {
      name: 'Card processing',
      category: 'Finance',
      status: 'Active',
      cost: { amount: '0.00', currency: 'GHS' },
      cycle: 'Monthly',
      renewal: '2026-10-31',
      plan: 'Merchant',
      seats: 1,
      basis: 'Percentage',
      rate: '2.5',
      baseAmount: '1000.00',
      departments: ['Finance', 'Sales', 'Finance'],
    };
    expect(
      (
        await call(`/${workspace}/subscriptions`, {
          method: 'POST',
          body: { ...plan, basis: 'Range', upper: '-1' },
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await call(`/${workspace}/subscriptions`, {
          method: 'POST',
          body: {
            ...plan,
            basis: 'Range',
            cost: { amount: '50', currency: 'GHS' },
            upper: '20',
          },
        })
      ).status,
    ).toBe(422);
    const created = await call(`/${workspace}/subscriptions`, {
      method: 'POST',
      body: plan,
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      basis: 'Percentage',
      rate: '2.50',
      baseAmount: '1000.00',
      cost: { amount: '25.00', currency: 'GHS' },
      departments: ['Finance', 'Sales'],
      department: 'Finance',
    });
    const path = `/${workspace}/subscriptions/${String(created.body.id)}`;
    const settle = (body: object, revision: number) =>
      call(`${path}/settlements`, { method: 'POST', body, revision });

    // A percentage bill must match its base; the payment cannot exceed it.
    expect(
      (
        await settle(
          { date: '2026-11-01', amount: '10', actual: '30', billBase: '1000' },
          1,
        )
      ).status,
    ).toBe(422);
    const partial = await settle(
      { date: '2026-11-01', amount: '10', actual: '30', billBase: '1200' },
      1,
    );
    expect(partial.status).toBe(201);
    expect(partial.body).toMatchObject({
      action: 'Payment',
      dueOn: '2026-10-31',
      actual: { amount: '30.00', currency: 'GHS' },
      billBase: { amount: '1200.00', currency: 'GHS' },
      billRate: '2.50',
      planName: 'Card processing',
      planLabel: 'Merchant',
      sequence: 1,
    });
    expect(partial.body.movedTo).toBeUndefined();
    expect((await settle({ date: '2026-11-02', amount: '25' }, 2)).status).toBe(
      409,
    );
    expect(
      (await settle({ date: '2026-11-02', amount: '0', waive: true }, 2))
        .status,
    ).toBe(422);
    const waived = await settle(
      { date: '2026-11-02', amount: '0', waive: true, note: 'Fee rebate' },
      2,
    );
    expect(waived.body).toMatchObject({
      action: 'Waiver',
      waived: { amount: '20.00', currency: 'GHS' },
      movedTo: '2026-11-30',
    });
    expect((await call(path)).body).toMatchObject({
      renewal: '2026-11-30',
      revision: 3,
    });

    // Only the latest entry can be reversed, and that restores its period.
    const reverse = (id: unknown, revision: number) =>
      call(`${path}/payments/${String(id)}/reversals`, {
        method: 'POST',
        body: { date: '2026-11-03', reason: 'Entered twice' },
        revision,
      });
    expect((await reverse(partial.body.id, 3)).status).toBe(409);
    const undone = await reverse(waived.body.id, 3);
    expect(undone.status).toBe(201);
    expect(undone.body).toMatchObject({
      action: 'Reversal',
      reversesId: waived.body.id,
      sequence: 3,
    });
    expect((await call(path)).body).toMatchObject({
      renewal: '2026-10-31',
      anchorDay: 31,
    });
    const full = await settle({ date: '2026-11-04', amount: '20' }, 4);
    expect(full.body).toMatchObject({ movedTo: '2026-11-30', sequence: 4 });
    const history = (await call(`${path}/payments`)).body.entries as {
      action: string;
    }[];
    expect(history.map(({ action }) => action)).toEqual([
      'Payment',
      'Reversal',
      'Waiver',
      'Payment',
    ]);

    // Trash keeps a subscription with payments; one without can go for good.
    const archive = (id: unknown, revision: number) =>
      fetch(`${base}/api/v2/workspaces/${workspace}/archive`, {
        method: 'POST',
        headers: {
          origin: base,
          cookie: actor,
          'content-type': 'application/json',
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          action: 'archive',
          targets: [{ kind: 'subscription', id, revision }],
        }),
      });
    const remove = (id: unknown, revision: number) =>
      fetch(
        `${base}/api/v2/workspaces/${workspace}/subscriptions/${String(id)}`,
        {
          method: 'DELETE',
          headers: { origin: base, cookie: actor, 'if-match': `"${revision}"` },
        },
      );
    expect((await remove(created.body.id, 5)).status).toBe(409);
    expect((await archive(created.body.id, 5)).status).toBe(204);
    expect((await remove(created.body.id, 6)).status).toBe(409);
    const spare = await call(`/${workspace}/subscriptions`, {
      method: 'POST',
      body: { ...plan, name: 'Spare plan' },
    });
    expect((await archive(spare.body.id, 1)).status).toBe(204);
    expect((await remove(spare.body.id, 1)).status).toBe(412);
    expect((await remove(spare.body.id, 2)).status).toBe(204);
    expect((await call(`${path}`)).status).toBe(200);
  });

  it('summarizes a workspace by currency without converting money', async () => {
    cookie = '';
    expect(
      (
        await post(
          'sign-up/email',
          {
            email: `analyst-${crypto.randomUUID()}@example.com`,
            password,
            name: 'Analyst',
          },
          '192.0.2.59',
        )
      ).ok,
    ).toBe(true);
    const actor = cookie;
    const call = async (
      path: string,
      init: { body?: object; revision?: number } = {},
    ) => {
      const response = await fetch(`${base}/api/v2/workspaces${path}`, {
        method: init.body ? 'POST' : 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body
            ? {
                'content-type': 'application/json',
                'idempotency-key': crypto.randomUUID(),
              }
            : {}),
          ...(init.revision ? { 'if-match': `"${init.revision}"` } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      return {
        status: response.status,
        body: (await response.json()) as Record<string, unknown>,
      };
    };
    const workspace = ((await call('')).body.entries as { id: string }[])[0].id;
    const at = `/${workspace}`;
    await call(`${at}/tools`, {
      body: {
        name: 'Router admin',
        category: 'Network',
        department: 'IT',
        access: 'Free',
        status: 'Active',
      },
    });
    const subscription = (name: string, extra: object) =>
      call(`${at}/subscriptions`, {
        body: {
          name,
          category: 'Utilities',
          department: 'Operations',
          status: 'Active',
          plan: 'Business',
          seats: 1,
          ...extra,
        },
      });
    const yearly = await subscription('Annual licence', {
      cost: { amount: '1200.00', currency: 'GHS' },
      cycle: 'Yearly',
      renewal: '2027-01-10',
    });
    await subscription('Phone line', {
      cost: { amount: '250.00', currency: 'GHS' },
      cycle: 'Monthly',
      renewal: '2027-02-15',
    });
    await subscription('Hosting', {
      cost: { amount: '30', currency: 'USD' },
      cycle: 'Monthly',
      renewal: '2027-03-20',
      status: 'Paused',
    });
    expect(
      (
        await call(`${at}/subscriptions/${String(yearly.body.id)}/payments`, {
          body: {
            date: '2027-01-20',
            amount: { amount: '100.00', currency: 'GHS' },
          },
          revision: 1,
        })
      ).status,
    ).toBe(201);

    const overview = await call(
      `${at}/overview?asOf=2027-02-01&until=2027-02-28`,
    );
    expect(overview.status).toBe(200);
    expect(overview.body).toEqual({
      asOf: '2027-02-01',
      until: '2027-02-28',
      tools: 1,
      subscriptions: 3,
      records: 0,
      activeSubscriptions: 2,
      overdue: 1,
      dueSoon: 1,
      byCurrency: [
        {
          currency: 'GHS',
          monthlyEquivalent: '350.00',
          loggedPayments: '100.00',
          loggedReversals: '0.00',
        },
      ],
      months: [
        {
          currency: 'GHS',
          period: '2027-01',
          loggedPayments: '100.00',
          loggedReversals: '0.00',
        },
      ],
    });
    const defaults = await call(`${at}/overview`);
    expect(defaults.status).toBe(200);
    expect(defaults.body.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(
      (await call(`${at}/overview?asOf=2027-02-01&until=2026-01-01`)).status,
    ).toBe(400);
    expect((await call(`${at}/options`)).body).toEqual({
      categories: ['Network', 'Utilities'],
      departments: ['IT', 'Operations'],
    });
  });

  it('keeps favorites personal, archives atomically and logs activity', async () => {
    cookie = '';
    expect(
      (
        await post(
          'sign-up/email',
          {
            email: `organizer-${crypto.randomUUID()}@example.com`,
            password,
            name: 'Organizer',
          },
          '192.0.2.60',
        )
      ).ok,
    ).toBe(true);
    const actor = cookie;
    const call = async (
      path: string,
      init: { method?: string; body?: object; key?: string } = {},
    ) => {
      const response = await fetch(`${base}/api/v2/workspaces${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': init.key ?? crypto.randomUUID() }
            : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };
    const workspace = ((await call('')).body.entries as { id: string }[])[0].id;
    const at = `/${workspace}`;
    const tools: string[] = [];
    for (const name of ['Alpha', 'Beta']) {
      const created = await call(`${at}/tools`, {
        method: 'POST',
        body: { name, category: 'General', access: 'Free', status: 'Active' },
      });
      tools.push(String(created.body.id));
    }
    const listed = async (query: string) =>
      (
        (await call(`${at}/tools${query}`)).body.entries as { id: string }[]
      ).map(({ id }) => id);

    expect(
      (
        await call(`${at}/favorites`, {
          method: 'PUT',
          body: { target: { kind: 'tool', id: tools[0] }, favorite: true },
        })
      ).status,
    ).toBe(204);
    expect(
      (
        await call(`${at}/favorites`, {
          method: 'PUT',
          body: {
            target: { kind: 'tool', id: crypto.randomUUID() },
            favorite: true,
          },
        })
      ).status,
    ).toBe(404);
    expect(await listed('?favorite=true')).toEqual([tools[0]]);
    expect(await listed('?favorite=false')).toEqual([tools[1]]);

    // A stale revision in the selection rolls back the whole archive.
    expect(
      (
        await call(`${at}/archive`, {
          method: 'POST',
          body: {
            action: 'archive',
            targets: [
              { kind: 'tool', id: tools[0], revision: 1 },
              { kind: 'tool', id: tools[1], revision: 9 },
            ],
          },
        })
      ).status,
    ).toBe(412);
    expect((await listed('')).sort()).toEqual([...tools].sort());
    const key = crypto.randomUUID();
    const selection = {
      action: 'archive',
      targets: tools.map((id) => ({ kind: 'tool', id, revision: 1 })),
    };
    expect(
      (await call(`${at}/archive`, { method: 'POST', body: selection, key }))
        .status,
    ).toBe(204);
    expect(
      (await call(`${at}/archive`, { method: 'POST', body: selection, key }))
        .status,
    ).toBe(204);
    expect(await listed('')).toEqual([]);
    expect((await listed('?archived=true')).sort()).toEqual([...tools].sort());
    expect(
      (
        await call(`${at}/archive`, {
          method: 'POST',
          body: {
            action: 'restore',
            targets: [{ kind: 'tool', id: tools[1], revision: 2 }],
          },
        })
      ).status,
    ).toBe(204);
    expect(await listed('')).toEqual([tools[1]]);

    // Only an archived tool can be deleted for good, at its current revision.
    expect(
      (await call(`${at}/tools/${tools[1]}`, { method: 'DELETE' })).status,
    ).toBe(428);
    const remove = (id: string, revision: number) =>
      fetch(`${base}/api/v2/workspaces${at}/tools/${id}`, {
        method: 'DELETE',
        headers: { origin: base, cookie: actor, 'if-match': `"${revision}"` },
      });
    expect((await remove(tools[1], 3)).status).toBe(409);
    expect((await remove(tools[0], 1)).status).toBe(412);
    expect((await remove(tools[0], 2)).status).toBe(204);
    expect(await listed('?archived=true')).toEqual([]);
    expect(await listed('?favorite=true')).toEqual([]);

    const activity = (await call(`${at}/activity?limit=3`)).body as {
      entries: { action: string; target?: { id: string } }[];
      nextCursor?: string;
    };
    expect(activity.entries.map(({ action }) => action)).toEqual([
      'tool.deleted',
      'tool.restored',
      'tool.archived',
    ]);
    const older = (await call(`${at}/activity?cursor=${activity.nextCursor}`))
      .body.entries as { action: string }[];
    expect(older.map(({ action }) => action)).toEqual([
      'tool.archived',
      'tool.created',
      'tool.created',
    ]);
  });

  it('shares an organization workspace through invitations and roles', async () => {
    const users: string[] = [];
    for (const [name, ip] of [
      ['Lead', '192.0.2.61'],
      ['Joiner', '192.0.2.62'],
      ['Stranger', '192.0.2.63'],
    ]) {
      cookie = '';
      const response = await post(
        'sign-up/email',
        {
          email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
          password,
          name,
        },
        ip,
      );
      expect(response.ok).toBe(true);
      users.push(cookie);
    }
    const [lead, joiner, stranger] = users;
    const call = async (
      path: string,
      actor: string,
      init: { method?: string; body?: object } = {},
    ) => {
      const response = await fetch(`${base}/api/v2${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': crypto.randomUUID() }
            : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };

    expect(
      (
        await call('/workspaces', lead, {
          method: 'POST',
          body: { name: 'Studio', timeZone: 'Mars/Base' },
        })
      ).status,
    ).toBe(422);
    const created = await call('/workspaces', lead, {
      method: 'POST',
      body: {
        name: ' Studio ',
        timeZone: 'Africa/Accra',
        defaultCurrency: 'GHS',
      },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      name: 'Studio',
      kind: 'organization',
      timeZone: 'Africa/Accra',
      defaultCurrency: 'GHS',
    });
    const at = `/workspaces/${String(created.body.id)}`;

    // Only supervisors invite; the token is never listed again.
    expect(
      (
        await call(`${at}/invitations`, stranger, {
          method: 'POST',
          body: { role: 'Staff' },
        })
      ).status,
    ).toBe(404);
    const invitation = await call(`${at}/invitations`, lead, {
      method: 'POST',
      body: { role: 'Staff' },
    });
    expect(invitation.status).toBe(201);
    const token = String(invitation.body.token);
    const pending = await call(`${at}/invitations`, lead);
    expect(JSON.stringify(pending.body)).not.toContain(token);
    expect((pending.body.entries as unknown[]).length).toBe(1);

    expect(
      (
        await call('/invitations/accept', joiner, {
          method: 'POST',
          body: { token: 'x'.repeat(43) },
        })
      ).status,
    ).toBe(404);
    const joined = await call('/invitations/accept', joiner, {
      method: 'POST',
      body: { token },
    });
    expect(joined.status).toBe(200);
    expect(joined.body.id).toBe(created.body.id);
    expect(
      (
        await call('/invitations/accept', stranger, {
          method: 'POST',
          body: { token },
        })
      ).status,
    ).toBe(404);

    // Staff can add tools but cannot manage members, and see no emails.
    expect(
      (
        await call(`${at}/tools`, joiner, {
          method: 'POST',
          body: {
            name: 'Shared',
            category: 'General',
            access: 'Free',
            status: 'Active',
          },
        })
      ).status,
    ).toBe(201);
    const seen = (await call(`${at}/members`, joiner)).body.entries as {
      userId: string;
      role: string;
      email?: string;
      isYou: boolean;
    }[];
    expect(seen.map(({ role }) => role)).toEqual(['Supervisor', 'Staff']);
    expect(seen.some(({ email }) => email)).toBe(false);
    const leadId = seen.find(({ isYou }) => !isYou)!.userId;
    const joinerId = seen.find(({ isYou }) => isYou)!.userId;
    expect(
      (
        await call(`${at}/members/${leadId}`, joiner, {
          method: 'PATCH',
          body: { role: 'Viewer' },
        })
      ).status,
    ).toBe(403);

    // The last supervisor cannot step down or leave.
    expect(
      (
        await call(`${at}/members/${leadId}`, lead, {
          method: 'PATCH',
          body: { role: 'Staff' },
        })
      ).body.code,
    ).toBe('LAST_SUPERVISOR');
    expect(
      (await call(`${at}/members/${leadId}`, lead, { method: 'DELETE' })).body
        .code,
    ).toBe('LAST_SUPERVISOR');

    expect(
      (
        await call(`${at}/members/${joinerId}`, lead, {
          method: 'PATCH',
          body: { role: 'Viewer' },
        })
      ).body,
    ).toEqual({ userId: joinerId, role: 'Viewer' });
    expect(
      (
        await call(`${at}/tools`, joiner, {
          method: 'POST',
          body: {
            name: 'Blocked',
            category: 'General',
            access: 'Free',
            status: 'Active',
          },
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(`${at}/members/${joinerId}`, joiner, { method: 'DELETE' }))
        .status,
    ).toBe(204);
    expect((await call(`${at}/tools`, joiner)).status).toBe(404);

    // Personal workspaces stay single-member.
    const personal = (
      (await call('/workspaces', lead)).body.entries as {
        id: string;
        kind: string;
      }[]
    ).find(({ kind }) => kind === 'personal')!;
    expect(
      (
        await call(`/workspaces/${personal.id}/invitations`, lead, {
          method: 'POST',
          body: { role: 'Staff' },
        })
      ).body.code,
    ).toBe('PERSONAL_WORKSPACE');
  });

  it('keeps template versions, validates records and hands over open work when access ends', async () => {
    const users: string[] = [];
    for (const [name, ip] of [
      ['Supervisor', '192.0.2.71'],
      ['Ama', '192.0.2.72'],
      ['Mia', '192.0.2.73'],
      ['Ben', '192.0.2.74'],
    ]) {
      cookie = '';
      const response = await post(
        'sign-up/email',
        {
          email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
          password,
          name,
        },
        ip,
      );
      expect(response.ok).toBe(true);
      users.push(cookie);
    }
    const [lead, ama, mia, ben] = users;
    const call = async (
      path: string,
      actor: string,
      init: {
        method?: string;
        body?: object;
        key?: string;
        ifMatch?: string;
      } = {},
    ) => {
      const response = await fetch(`${base}/api/v2${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': init.key ?? crypto.randomUUID() }
            : {}),
          ...(init.ifMatch ? { 'if-match': init.ifMatch } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        etag: response.headers.get('etag') ?? '',
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };
    const workspace = await call('/workspaces', lead, {
      method: 'POST',
      body: { name: 'Studio North', timeZone: 'Africa/Accra' },
    });
    const at = `/workspaces/${String(workspace.body.id)}`;
    for (const [actor, role] of [
      [ama, 'Staff'],
      [mia, 'Staff'],
      [ben, 'Viewer'],
    ]) {
      const invitation = await call(`${at}/invitations`, lead, {
        method: 'POST',
        body: { role },
      });
      expect(
        (
          await call('/invitations/accept', actor, {
            method: 'POST',
            body: { token: invitation.body.token },
          })
        ).status,
      ).toBe(200);
    }
    const members = (await call(`${at}/members`, lead)).body.entries as {
      userId: string;
      name: string;
    }[];
    const id = (name: string) => members.find((m) => m.name === name)!.userId;

    // Only a supervisor designs templates, and the fields are validated.
    const definition = {
      name: 'Service visit',
      fields: [
        { id: 'technician', label: 'Technician', kind: 'text', required: true },
        { id: 'due', label: 'Next service', kind: 'date', required: false },
        {
          id: 'result',
          label: 'Result',
          kind: 'choice',
          required: true,
          options: ['Passed', 'Needs parts'],
        },
        {
          id: 'parts',
          label: 'Parts',
          kind: 'group',
          required: false,
          children: [
            { id: 'item', label: 'Part', kind: 'text', required: true },
            { id: 'qty', label: 'Quantity', kind: 'number', required: true },
          ],
        },
      ],
    };
    expect(
      (await call(`${at}/templates`, ama, { method: 'POST', body: definition }))
        .status,
    ).toBe(403);
    const bad = await call(`${at}/templates`, lead, {
      method: 'POST',
      body: {
        name: 'Broken',
        fields: [
          { id: 'a', label: 'A', kind: 'text', required: true },
          { id: 'a', label: 'B', kind: 'text', required: true },
          { id: 'c', label: 'C', kind: 'colour', required: true },
        ],
      },
    });
    expect(bad.status).toBe(422);
    expect(bad.body.errors).toEqual(
      expect.arrayContaining([
        { pointer: '/fields/2/kind', code: 'isIn' },
        { pointer: '/fields/1/id', code: 'unique' },
      ]),
    );
    const key = crypto.randomUUID();
    const template = await call(`${at}/templates`, lead, {
      method: 'POST',
      body: definition,
      key,
    });
    expect(template.status).toBe(201);
    expect(template.body).toMatchObject({ version: 1, revision: 1 });
    const replay = await call(`${at}/templates`, lead, {
      method: 'POST',
      body: definition,
      key,
    });
    expect(replay.body.id).toBe(template.body.id);
    const templateId = String(template.body.id);

    // A key names a template the way the tracker does, once per workspace.
    const keyed = await call(`${at}/templates`, lead, {
      method: 'POST',
      body: { ...definition, key: 'studio-service' },
    });
    expect(keyed.status).toBe(201);
    expect(keyed.body.key).toBe('studio-service');
    expect(
      (
        await call(`${at}/templates`, lead, {
          method: 'POST',
          body: { ...definition, key: 'studio-service' },
        })
      ).body.code,
    ).toBe('TEMPLATE_KEY_TAKEN');

    // A staff record needs complete values only when marked Complete.
    const record = (overrides: object = {}) => ({
      name: 'Studio AC service',
      category: 'Maintenance',
      templateId,
      templateVersion: 1,
      status: 'Complete',
      values: {
        technician: 'Abena',
        result: 'Passed',
        parts: [
          { rowId: crypto.randomUUID(), values: { item: 'Filter', qty: '2' } },
        ],
      },
      ...overrides,
    });
    const invalid = await call(`${at}/records`, ama, {
      method: 'POST',
      body: record({
        values: { result: 'Maybe', due: '2026-02-30', extra: 'x' },
      }),
    });
    expect(invalid.status).toBe(422);
    expect(invalid.body.errors).toEqual(
      expect.arrayContaining([
        { pointer: '/values/technician', code: 'required' },
        { pointer: '/values/result', code: 'choice' },
        { pointer: '/values/due', code: 'date' },
        { pointer: '/values/extra', code: 'unknownField' },
      ]),
    );
    expect(
      (
        await call(`${at}/records`, ama, {
          method: 'POST',
          body: record({ status: 'Draft', values: { result: 'Passed' } }),
        })
      ).status,
    ).toBe(201);
    expect(
      (await call(`${at}/records`, ben, { method: 'POST', body: record() }))
        .status,
    ).toBe(403);
    expect(
      (
        await call(`${at}/records`, ama, {
          method: 'POST',
          body: record({ assigneeId: id('Mia') }),
        })
      ).status,
    ).toBe(403);
    const amaRecord = await call(`${at}/records`, ama, {
      method: 'POST',
      body: record(),
    });
    expect(amaRecord.status).toBe(201);
    expect(amaRecord.body).toMatchObject({
      assigneeId: id('Ama'),
      status: 'Complete',
      handovers: [],
    });
    const recordAt = `${at}/records/${String(amaRecord.body.id)}`;

    // Mia cannot edit Ama's work; the supervisor can, with the current revision.
    expect(
      (
        await call(recordAt, mia, {
          method: 'PUT',
          body: record({ name: 'Taken' }),
          ifMatch: amaRecord.etag,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(recordAt, lead, {
          method: 'PUT',
          body: record({ name: 'Stale' }),
          ifMatch: '"9"',
        })
      ).status,
    ).toBe(412);

    // A new template version leaves older records on the version they used.
    const v2 = await call(`${at}/templates/${templateId}/versions`, lead, {
      method: 'POST',
      body: {
        name: 'Service visit',
        fields: [
          { id: 'technician', label: 'Engineer', kind: 'text', required: true },
        ],
      },
      ifMatch: template.etag,
    });
    expect(v2.status).toBe(201);
    expect(v2.body).toMatchObject({ version: 2, revision: 2 });
    expect(
      (await call(`${at}/templates/${templateId}/versions/1`, ama)).body.fields,
    ).toHaveLength(4);
    expect((await call(recordAt, ama)).body.templateVersion).toBe(1);

    // The server works out calculations itself and drops hidden fields.
    const v3 = await call(`${at}/templates/${templateId}/versions`, lead, {
      method: 'POST',
      body: {
        name: 'Service visit',
        fields: [
          { id: 'technician', label: 'Engineer', kind: 'text', required: true },
          { id: 'paid', label: 'Paid', kind: 'checkbox', required: false },
          {
            id: 'receipt',
            label: 'Receipt',
            kind: 'file',
            required: true,
            showWhen: { source: 'paid', equals: 'true' },
          },
          {
            id: 'lines',
            label: 'Parts',
            kind: 'group',
            required: false,
            children: [
              { id: 'qty', label: 'Qty', kind: 'number', required: true },
              {
                id: 'price',
                label: 'Price',
                kind: 'money',
                unit: 'GHS',
                required: true,
              },
            ],
          },
          {
            id: 'total',
            label: 'Total',
            kind: 'calculation',
            unit: 'GHS',
            required: false,
            formula: {
              mode: 'sumProduct',
              left: 'qty',
              right: 'price',
              group: 'lines',
            },
          },
        ],
      },
      ifMatch: v2.etag,
    });
    expect(v3.status).toBe(201);
    const costed = await call(`${at}/records`, ama, {
      method: 'POST',
      body: record({
        name: 'Costed visit',
        templateVersion: 3,
        values: {
          technician: 'Abena',
          paid: false,
          receipt: 'ignored',
          total: '1',
          lines: [
            {
              rowId: crypto.randomUUID(),
              values: { qty: '3', price: '12.50' },
            },
          ],
        },
      }),
    });
    expect(costed.status).toBe(201);
    expect(costed.body.values).toEqual({
      technician: 'Abena',
      paid: false,
      total: '37.50',
      lines: [
        expect.objectContaining({ values: { qty: '3', price: '12.50' } }),
      ],
    });

    // A record keeps its follow-up, completed rounds, departments and the
    // item it was logged against.
    const followed = (related: object) =>
      record({
        name: 'Quarterly service',
        departments: ['Operations', 'Production'],
        values: { technician: 'Abena', result: 'Passed', due: '2027-03-31' },
        followUp: {
          source: 'due',
          date: '2027-03-31',
          repeat: 'Quarterly',
          lead: 14,
        },
        occurrences: [
          {
            date: '2026-12-21',
            due: '2026-12-31',
            note: 'Serviced',
            label: 'Q4',
          },
        ],
        related,
      });
    expect(
      (
        await call(`${at}/records`, lead, {
          method: 'POST',
          body: followed({ kind: 'tool', id: crypto.randomUUID() }),
        })
      ).body.errors,
    ).toEqual([{ pointer: '/related', code: 'unknownTarget' }]);
    const scheduled = await call(`${at}/records`, lead, {
      method: 'POST',
      body: followed({ kind: 'record', id: String(costed.body.id) }),
    });
    expect(scheduled.status).toBe(201);
    expect(scheduled.body).toMatchObject({
      department: 'Operations',
      departments: ['Operations', 'Production'],
      followUp: { source: 'due', repeat: 'Quarterly', lead: 14 },
      progress: null,
      occurrences: [{ label: 'Q4', due: '2026-12-31' }],
      related: { kind: 'record', id: costed.body.id },
      assigneeId: null,
    });

    // Removing Ama hands her open work to Mia and keeps the history.
    expect(
      (
        await call(`${at}/members/${id('Ama')}?handTo=${id('Ben')}`, lead, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await call(`${at}/members/${id('Ama')}?handTo=${id('Mia')}`, lead, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(204);
    const handed = await call(recordAt, mia);
    expect(handed.body).toMatchObject({
      assigneeId: id('Mia'),
      revision: 2,
      handovers: [
        {
          fromUserId: id('Ama'),
          toUserId: id('Mia'),
          reason: 'Member removed',
        },
      ],
    });
    expect((await call(recordAt, ama)).status).toBe(404);
    expect(
      (await call(`${at}/records?assignee=me`, mia)).body.entries as unknown[],
    ).toHaveLength(3);
    const history = (await call(`${recordAt}/revisions`, lead)).body
      .entries as { revision: number; actorId: string }[];
    expect(history.map((entry) => entry.revision)).toEqual([2, 1]);
    expect(history[1].actorId).toBe(id('Ama'));

    // Making Mia a viewer puts her open work in the supervisor queue.
    expect(
      (
        await call(`${at}/members/${id('Mia')}`, lead, {
          method: 'PATCH',
          body: { role: 'Viewer' },
        })
      ).status,
    ).toBe(200);
    const queued = await call(recordAt, lead);
    expect(queued.body.assigneeId).toBeNull();
    expect((queued.body.handovers as unknown[]).length).toBe(2);
    expect(
      (await call(`${at}/records?assignee=none`, lead)).body
        .entries as unknown[],
    ).toHaveLength(4);

    // The supervisor assigns it to themselves; that is a recorded handover too.
    const taken = await call(recordAt, lead, {
      method: 'PUT',
      body: record({ assigneeId: id('Supervisor') }),
      ifMatch: queued.etag,
    });
    expect(taken.status).toBe(200);
    expect(taken.body).toMatchObject({ assigneeId: id('Supervisor') });
    expect((taken.body.handovers as { reason: string }[]).at(-1)?.reason).toBe(
      'Reassigned',
    );

    // Records can be starred, moved to Trash (by whoever may edit them) and
    // then deleted for good.
    const recordId = String(taken.body.id);
    const target = (revision: number) => ({
      kind: 'record',
      id: recordId,
      revision,
    });
    expect(
      (
        await call(`${at}/favorites`, lead, {
          method: 'PUT',
          body: { target: { kind: 'record', id: recordId }, favorite: true },
        })
      ).status,
    ).toBe(204);
    expect(
      (
        (await call(`${at}/records?favorite=true`, lead)).body
          .entries as unknown[]
      ).map((x) => (x as { id: string }).id),
    ).toEqual([recordId]);
    expect(
      (
        await call(`${at}/archive`, mia, {
          method: 'POST',
          body: {
            action: 'archive',
            targets: [target(Number(taken.body.revision))],
          },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(recordAt, lead, {
          method: 'DELETE',
          ifMatch: taken.etag,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(`${at}/archive`, lead, {
          method: 'POST',
          body: {
            action: 'archive',
            targets: [target(Number(taken.body.revision))],
          },
        })
      ).status,
    ).toBe(204);
    const trashed = await call(recordAt, lead);
    expect(trashed.body.archivedAt).toEqual(expect.any(String));
    expect(
      (
        (await call(`${recordAt}/revisions`, lead)).body.entries as {
          revision: number;
        }[]
      )[0].revision,
    ).toBe(trashed.body.revision);
    expect(
      (await call(recordAt, lead, { method: 'DELETE', ifMatch: trashed.etag }))
        .status,
    ).toBe(204);
    expect((await call(recordAt, lead)).status).toBe(404);

    // Featured fields are checked, and an archived template takes no new records.
    const featuredBad = await call(
      `${at}/templates/${templateId}/versions`,
      lead,
      {
        method: 'POST',
        body: { ...definition, featured: ['parts', 'nope'] },
        ifMatch: v3.etag,
      },
    );
    expect(featuredBad.status).toBe(422);
    const v4 = await call(`${at}/templates/${templateId}/versions`, lead, {
      method: 'POST',
      body: { ...definition, featured: ['result', 'technician'] },
      ifMatch: v3.etag,
    });
    expect(v4.status).toBe(201);
    expect(v4.body.featured).toEqual(['result', 'technician']);
    expect(
      (
        await call(`${at}/templates/${templateId}/archived`, mia, {
          method: 'PUT',
          body: { archived: true },
          ifMatch: v4.etag,
        })
      ).status,
    ).toBe(403);
    const shelved = await call(`${at}/templates/${templateId}/archived`, lead, {
      method: 'PUT',
      body: { archived: true },
      ifMatch: v4.etag,
    });
    expect(shelved.status).toBe(200);
    expect(shelved.body).toMatchObject({
      version: 4,
      featured: ['result', 'technician'],
    });
    expect(shelved.body.archivedAt).toEqual(expect.any(String));
    const listed = async (archived: boolean) =>
      (
        (await call(`${at}/templates?archived=${archived}`, lead)).body
          .entries as { id: string }[]
      ).map((entry) => entry.id);
    expect(await listed(true)).toEqual([templateId]);
    expect(await listed(false)).not.toContain(templateId);

    // A form changed for one record is kept but never becomes the latest.
    const own = await call(`${at}/templates/${templateId}/versions`, lead, {
      method: 'POST',
      body: { ...definition, name: 'Just this visit', recordOnly: true },
      ifMatch: shelved.etag,
    });
    expect(own.status).toBe(201);
    expect(own.body).toMatchObject({ version: 5, recordOnly: true });
    expect(
      (await call(`${at}/templates/${templateId}`, lead)).body,
    ).toMatchObject({ version: 4, name: 'Service visit' });
    const single = await call(`${at}/templates`, lead, {
      method: 'POST',
      body: { ...definition, name: 'One-off form', recordOnly: true },
    });
    expect(single.body).toMatchObject({ version: 1, recordOnly: true });
    expect(await listed(false)).not.toContain(single.body.id);
    expect(
      (
        await call(`${at}/records`, lead, {
          method: 'POST',
          body: record({ templateVersion: 4 }),
        })
      ).status,
    ).toBe(409);
  });

  it('moves records through approval and keeps what was signed', async () => {
    const users: string[] = [];
    for (const [name, ip] of [
      ['Lead', '192.0.2.81'],
      ['Kofi', '192.0.2.82'],
    ]) {
      cookie = '';
      const response = await post(
        'sign-up/email',
        {
          email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
          password,
          name,
        },
        ip,
      );
      expect(response.ok).toBe(true);
      users.push(cookie);
    }
    const [lead, kofi] = users;
    const call = async (
      path: string,
      actor: string,
      init: { method?: string; body?: object; ifMatch?: string } = {},
    ) => {
      const response = await fetch(`${base}/api/v2${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': crypto.randomUUID() }
            : {}),
          ...(init.ifMatch ? { 'if-match': init.ifMatch } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        etag: response.headers.get('etag') ?? '',
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };
    const workspace = await call('/workspaces', lead, {
      method: 'POST',
      body: { name: 'Review Desk', timeZone: 'Africa/Accra' },
    });
    const at = `/workspaces/${String(workspace.body.id)}`;
    const invitation = await call(`${at}/invitations`, lead, {
      method: 'POST',
      body: { role: 'Staff' },
    });
    await call('/invitations/accept', kofi, {
      method: 'POST',
      body: { token: invitation.body.token },
    });
    const template = await call(`${at}/templates`, lead, {
      method: 'POST',
      body: {
        name: 'Inspection',
        fields: [
          { id: 'result', label: 'Result', kind: 'text', required: true },
        ],
      },
    });
    const input = (overrides: object = {}) => ({
      name: 'Boiler inspection',
      category: 'Safety',
      templateId: template.body.id,
      templateVersion: 1,
      status: 'Draft',
      values: { result: 'Passed' },
      ...overrides,
    });
    const created = await call(`${at}/records`, lead, {
      method: 'POST',
      body: input(),
    });
    expect(created.body).toMatchObject({ review: 'Open', reviews: [] });
    const recordAt = `${at}/records/${String(created.body.id)}`;
    const review = (actor: string, ifMatch: string, body: object) =>
      call(`${recordAt}/reviews`, actor, { method: 'POST', body, ifMatch });

    // Only a complete record can be submitted; staff take an unassigned one.
    expect(
      (await review(kofi, created.etag, { action: 'Submit' })).body.code,
    ).toBe('RECORD_INCOMPLETE');
    const complete = await call(recordAt, lead, {
      method: 'PUT',
      body: input({ status: 'Complete' }),
      ifMatch: created.etag,
    });
    const submitted = await review(kofi, complete.etag, { action: 'Submit' });
    expect(submitted.status).toBe(200);
    expect(submitted.body).toMatchObject({ review: 'Submitted' });
    expect(submitted.body.assigneeId).toEqual(expect.any(String));

    // Whoever sent it in can take it back until a supervisor answers.
    expect(
      (await review(lead, submitted.etag, { action: 'Withdraw' })).body.code,
    ).toBe('SUBMITTED_BY_ANOTHER');
    const back = await review(kofi, submitted.etag, { action: 'Withdraw' });
    expect(back.body).toMatchObject({ review: 'Open' });
    expect(
      (await review(kofi, back.etag, { action: 'Withdraw' })).body.code,
    ).toBe('REVIEW_CHANGED');
    const changed = await call(recordAt, kofi, {
      method: 'PUT',
      body: input({ status: 'Complete', name: 'Boiler check' }),
      ifMatch: back.etag,
    });
    expect(changed.status).toBe(200);
    const resubmitted = await review(kofi, changed.etag, { action: 'Submit' });
    expect(resubmitted.body).toMatchObject({ review: 'Submitted' });

    // Nothing changes while it waits, and staff cannot decide.
    expect(
      (
        await call(recordAt, kofi, {
          method: 'PUT',
          body: input({ status: 'Complete', name: 'Changed' }),
          ifMatch: resubmitted.etag,
        })
      ).body.code,
    ).toBe('RECORD_SUBMITTED');
    expect(
      (await review(kofi, resubmitted.etag, { action: 'Approve' })).status,
    ).toBe(403);
    expect(
      (await review(lead, resubmitted.etag, { action: 'Return' })).status,
    ).toBe(422);
    const returned = await review(lead, resubmitted.etag, {
      action: 'Return',
      note: 'Add the gauge reading.',
    });
    expect(returned.body).toMatchObject({ review: 'Returned' });
    const fixed = await call(recordAt, kofi, {
      method: 'PUT',
      body: input({
        status: 'Complete',
        values: { result: 'Passed at 2 bar' },
      }),
      ifMatch: returned.etag,
    });
    expect(fixed.status).toBe(200);
    const again = await review(kofi, fixed.etag, { action: 'Submit' });
    const approved = await review(lead, again.etag, { action: 'Approve' });
    expect(approved.body).toMatchObject({ review: 'Approved' });
    expect(
      (approved.body.reviews as { state: string; revision: number }[]).map(
        (entry) => entry.state,
      ),
    ).toEqual([
      'Submitted',
      'Open',
      'Submitted',
      'Returned',
      'Submitted',
      'Approved',
    ]);
    expect(
      (await call(`${at}/records?review=Approved`, lead)).body.entries,
    ).toHaveLength(1);

    // An approved record keeps its signed content; progress may move on.
    expect(
      (
        await call(recordAt, kofi, {
          method: 'PUT',
          body: input({ status: 'Complete', values: { result: 'Failed' } }),
          ifMatch: approved.etag,
        })
      ).body.code,
    ).toBe('RECORD_APPROVED');
    const progressed = await call(recordAt, kofi, {
      method: 'PUT',
      body: input({
        status: 'Complete',
        values: { result: 'Passed at 2 bar' },
        progress: {
          source: 'manual',
          date: '2027-06-30',
          repeat: 'Once',
          lead: 7,
        },
      }),
      ifMatch: approved.etag,
    });
    expect(progressed.status).toBe(200);
    expect(
      (
        await review(lead, progressed.etag, {
          action: 'Reopen',
          note: 'Recheck.',
        })
      ).body,
    ).toMatchObject({ review: 'Returned' });
  });

  it('records expense payments against a record and moves its due date', async () => {
    const users: string[] = [];
    for (const [name, ip] of [
      ['Payer', '192.0.2.91'],
      ['Viewer', '192.0.2.92'],
    ]) {
      cookie = '';
      const response = await post(
        'sign-up/email',
        {
          email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
          password,
          name,
        },
        ip,
      );
      expect(response.ok).toBe(true);
      users.push(cookie);
    }
    const [payer, viewer] = users;
    const call = async (
      path: string,
      actor: string,
      init: {
        method?: string;
        body?: object;
        ifMatch?: string;
        key?: string;
      } = {},
    ) => {
      const response = await fetch(`${base}/api/v2${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': init.key ?? crypto.randomUUID() }
            : {}),
          ...(init.ifMatch ? { 'if-match': init.ifMatch } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        etag: response.headers.get('etag') ?? '',
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };
    const workspace = await call('/workspaces', payer, {
      method: 'POST',
      body: { name: 'Expense Desk', timeZone: 'UTC' },
    });
    const at = `/workspaces/${String(workspace.body.id)}`;
    const invitation = await call(`${at}/invitations`, payer, {
      method: 'POST',
      body: { role: 'Viewer' },
    });
    await call('/invitations/accept', viewer, {
      method: 'POST',
      body: { token: invitation.body.token },
    });
    const template = await call(`${at}/templates`, payer, {
      method: 'POST',
      body: {
        key: 'team-recurring',
        name: 'Recurring expense',
        fields: [
          {
            id: 'currency',
            label: 'Currency',
            kind: 'choice',
            options: ['GHS', 'USD'],
            required: true,
          },
          {
            id: 'basis',
            label: 'Amount type',
            kind: 'choice',
            options: ['Exact', 'Estimate'],
            required: true,
          },
          { id: 'amount', label: 'Amount', kind: 'number', required: false },
          {
            id: 'due',
            label: 'Due date',
            kind: 'date',
            required: false,
            due: true,
          },
        ],
      },
    });
    expect(template.status).toBe(201);
    const input = (values: object = {}, overrides: object = {}) => ({
      name: 'Office internet',
      category: 'Utilities',
      templateId: template.body.id,
      templateVersion: 1,
      status: 'Complete',
      values: {
        currency: 'GHS',
        basis: 'Exact',
        amount: '100.00',
        due: '2027-01-31',
        ...values,
      },
      ...overrides,
    });
    const created = await call(`${at}/records`, payer, {
      method: 'POST',
      body: input(),
    });
    expect(created.body).toMatchObject({ ledger: null });
    const recordAt = `${at}/records/${String(created.body.id)}`;
    const today = new Date().toISOString().slice(0, 10);
    const settle = (
      actor: string,
      ifMatch: string,
      body: object,
      key?: string,
    ) =>
      call(`${recordAt}/settlements`, actor, {
        method: 'POST',
        body: { date: today, ...body },
        ifMatch,
        key,
      });

    // Viewers can't log payments; a stale revision is refused.
    expect(
      (await settle(viewer, created.etag, { amount: '40.00' })).status,
    ).toBe(403);
    expect((await settle(payer, '"999"', { amount: '40.00' })).status).toBe(
      412,
    );

    // A part payment keeps the period open and is safe to retry.
    const key = crypto.randomUUID();
    const part = await settle(payer, created.etag, { amount: '40.00' }, key);
    expect(part.status).toBe(201);
    expect(part.body).toMatchObject({
      action: 'Payment',
      amount: { amount: '40.00', currency: 'GHS' },
      dueOn: '2027-01-31',
      sequence: 1,
    });
    expect(part.body.movedTo).toBeUndefined();
    const replay = await settle(payer, created.etag, { amount: '40.00' }, key);
    expect(replay.body.id).toBe(part.body.id);
    let record = await call(recordAt, payer);
    expect(record.body).toMatchObject({
      revision: 2,
      ledger: { entries: 1, renewal: '2027-01-31' },
      followUp: { source: 'due', date: '2027-01-31', closed: false },
    });

    // While part paid, the currency and the schedule stay.
    expect(
      (
        await call(recordAt, payer, {
          method: 'PUT',
          body: input({ currency: 'USD' }),
          ifMatch: record.etag,
        })
      ).body.code,
    ).toBe('LEDGER_RULE');
    expect(
      (
        await call(recordAt, payer, {
          method: 'PUT',
          body: input(
            {},
            {
              followUp: {
                ...(record.body.followUp as object),
                date: '2027-02-15',
              },
            },
          ),
          ifMatch: record.etag,
        })
      ).body.code,
    ).toBe('LEDGER_RULE');

    // More than is owed is refused; the rest closes the period and moves the
    // due date on a month.
    expect(
      (await settle(payer, record.etag, { amount: '70.00' })).body.code,
    ).toBe('EXCEEDS_BALANCE');
    const rest = await settle(payer, record.etag, { amount: '60.00' });
    expect(rest.body).toMatchObject({ movedTo: '2027-02-28', sequence: 2 });
    record = await call(recordAt, payer);
    expect(record.body).toMatchObject({
      values: { due: '2027-02-28' },
      followUp: { date: '2027-02-28', closed: false, anchor: 31 },
      ledger: { entries: 2, renewal: '2027-02-28' },
    });

    // Only the latest line can be reversed, and reversing it returns the
    // due date to the period it paid.
    const reverse = (paymentId: unknown, ifMatch: string) =>
      call(`${recordAt}/payments/${String(paymentId)}/reversals`, payer, {
        method: 'POST',
        body: { date: today, reason: 'Entered twice' },
        ifMatch,
      });
    expect((await reverse(part.body.id, record.etag)).body.code).toBe(
      'NOT_LATEST',
    );
    const undone = await reverse(rest.body.id, record.etag);
    expect(undone.status).toBe(201);
    expect(undone.body).toMatchObject({
      action: 'Reversal',
      reversesId: rest.body.id,
      note: 'Entered twice',
    });
    record = await call(recordAt, payer);
    expect(record.body).toMatchObject({
      values: { due: '2027-01-31' },
      followUp: { date: '2027-01-31' },
      ledger: { entries: 3, renewal: '2027-01-31' },
    });
    const history = await call(`${recordAt}/payments`, viewer);
    expect(
      (history.body.entries as { action: string }[]).map((e) => e.action),
    ).toEqual(['Reversal', 'Payment', 'Payment']);

    // A draft isn't a bill yet.
    const draft = await call(`${at}/records`, payer, {
      method: 'POST',
      body: input({}, { status: 'Draft' }),
    });
    expect(
      (
        await call(
          `${at}/records/${String(draft.body.id)}/settlements`,
          payer,
          {
            method: 'POST',
            body: { date: today, amount: '10.00' },
            ifMatch: draft.etag,
          },
        )
      ).body.code,
    ).toBe('NOT_PAYABLE');
  });

  it('lets only the owner edit, remove from or delete a collection, with switches for adding and comments', async () => {
    const users: string[] = [];
    for (const [name, ip] of [
      ['Collection Lead', '192.0.2.111'],
      ['Collection Staff', '192.0.2.112'],
      ['Collection Second', '192.0.2.113'],
      ['Collection Viewer', '192.0.2.114'],
    ]) {
      cookie = '';
      const response = await post(
        'sign-up/email',
        {
          email: `${name.replace(' ', '-').toLowerCase()}-${crypto.randomUUID()}@example.com`,
          password,
          name,
        },
        ip,
      );
      expect(response.ok).toBe(true);
      users.push(cookie);
    }
    const [lead, staff, second, viewer] = users;
    const call = async (
      path: string,
      actor: string,
      init: { method?: string; body?: object; ifMatch?: string } = {},
    ) => {
      const response = await fetch(`${base}/api/v2${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': crypto.randomUUID() }
            : {}),
          ...(init.ifMatch ? { 'if-match': init.ifMatch } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        etag: response.headers.get('etag') ?? '',
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };
    const workspace = await call('/workspaces', lead, {
      method: 'POST',
      body: { name: 'Collections Ltd' },
    });
    const at = `/workspaces/${String(workspace.body.id)}`;
    await call(`${at}/branches`, lead, {
      method: 'PUT',
      body: { branches: ['Osu', 'Kumasi'] },
    });
    const invitation = await call(`${at}/invitations`, lead, {
      method: 'POST',
      body: { role: 'Staff', branch: 'Osu' },
    });
    await call('/invitations/accept', staff, {
      method: 'POST',
      body: { token: invitation.body.token },
    });
    for (const [actor, role] of [
      [second, 'Supervisor'],
      [viewer, 'Viewer'],
    ]) {
      const invited = await call(`${at}/invitations`, lead, {
        method: 'POST',
        body: { role, ...(role === 'Viewer' ? { branch: 'Osu' } : {}) },
      });
      expect(
        (
          await call('/invitations/accept', actor, {
            method: 'POST',
            body: { token: invited.body.token },
          })
        ).status,
      ).toBeLessThan(300);
    }
    const tool = async (name: string, extra: object = {}) =>
      (
        await call(`${at}/tools`, lead, {
          method: 'POST',
          body: {
            name,
            category: 'Ops',
            access: 'Free',
            status: 'Active',
            ...extra,
          },
        })
      ).body.id as string;
    const shared = await tool('Shared drive');
    const kumasi = await tool('Kumasi scanner', { branch: 'Kumasi' });
    const mine = (
      await call(`${at}/tools`, staff, {
        method: 'POST',
        body: {
          name: 'Osu tablet',
          category: 'Ops',
          access: 'Free',
          status: 'Active',
          branch: 'Osu',
        },
      })
    ).body.id as string;

    // Only supervisors create collections; names are unique.
    expect(
      (
        await call(`${at}/collections`, staff, {
          method: 'POST',
          body: { name: 'Mine', color: '#2089fc' },
        })
      ).status,
    ).toBe(403);
    const made = await call(`${at}/collections`, lead, {
      method: 'POST',
      body: { name: 'Store ops', color: '#2089fc' },
    });
    expect(made.status).toBe(201);
    expect(made.etag).toBe('"1"');
    const group = `${at}/collections/${String(made.body.id)}`;
    expect(
      (
        await call(`${at}/collections`, lead, {
          method: 'POST',
          body: { name: 'STORE OPS', color: '#2089fc' },
        })
      ).body.code,
    ).toBe('NAME_TAKEN');
    for (const id of [shared, kumasi])
      expect(
        (
          await call(`${group}/items`, lead, {
            method: 'PUT',
            body: { target: { kind: 'tool', id }, included: true },
          })
        ).status,
      ).toBe(204);

    // An unlisted collection is the owner's alone.
    expect((await call(`${at}/collections`, staff)).body.entries).toEqual([]);
    expect((await call(group, staff)).status).toBe(404);
    const listed = await call(group, lead, {
      method: 'PUT',
      body: { name: 'Store operations', color: '#9374f8', listed: true },
      ifMatch: made.etag,
    });
    expect(listed.body).toMatchObject({ revision: 2, listed: true });
    expect(
      (
        await call(group, lead, {
          method: 'PUT',
          body: { name: 'Stale', color: '#9374f8' },
          ifMatch: made.etag,
        })
      ).status,
    ).toBe(412);

    const item = async (actor: string, id: string, included: boolean) => {
      const { status, body } = await call(`${group}/items`, actor, {
        method: 'PUT',
        body: { target: { kind: 'tool', id }, included },
      });
      return [status, body.code];
    };
    let tag = listed.etag;
    const set = async (settings: object) => {
      const changed = await call(group, lead, {
        method: 'PUT',
        body: { name: 'Store operations', color: '#9374f8', ...settings },
        ifMatch: tag,
      });
      expect(changed.status).toBe(200);
      tag = changed.etag;
      return changed.body;
    };

    // Listing shows it to every member, each with the items in their reach,
    // and nothing more: adding is a separate switch, off at first.
    const seen = await call(group, staff);
    expect(seen.body).toMatchObject({
      items: [{ kind: 'tool', id: shared }],
      allowContributions: false,
      commentsEnabled: false,
      isOwner: false,
    });
    expect(await item(staff, mine, true)).toEqual([403, 'CONTRIBUTIONS_OFF']);
    expect(await item(second, mine, true)).toEqual([403, 'CONTRIBUTIONS_OFF']);

    // The owner lets others add. They add tools they work on, and never
    // remove anything, not even what they added.
    expect(await set({ allowContributions: true })).toMatchObject({
      listed: true,
      allowContributions: true,
      isOwner: true,
    });
    expect((await item(staff, mine, true))[0]).toBe(204);
    expect((await item(staff, mine, true))[0]).toBe(204);
    expect((await item(staff, kumasi, true))[0]).toBe(404);
    expect((await item(viewer, shared, true))[0]).toBe(403);
    for (const actor of [staff, second, viewer])
      expect(await item(actor, mine, false)).toEqual([403, 'FORBIDDEN']);
    expect((await call(group, lead)).body.items).toEqual([
      { kind: 'tool', id: shared },
      { kind: 'tool', id: kumasi },
      { kind: 'tool', id: mine, contributedBy: expect.any(String) },
    ]);
    expect((await item(lead, mine, false))[0]).toBe(204);

    // Hiding the collection closes it to additions too.
    await set({ listed: false });
    expect((await item(staff, mine, true))[0]).toBe(404);
    expect(await item(second, mine, true)).toEqual([403, 'CONTRIBUTIONS_OFF']);
    await set({ listed: true });

    // Another supervisor sees the collection but can't change it.
    expect((await call(group, second)).body.isOwner).toBe(false);
    expect(
      (
        await call(group, second, {
          method: 'PUT',
          body: { name: 'Taken over', color: '#9374f8' },
          ifMatch: tag,
        })
      ).status,
    ).toBe(403);

    // Comments: off until the owner switches them on, then open to anyone
    // who can see the collection.
    const comments = `${group}/comments`;
    const say = (actor: string, text: string) =>
      call(comments, actor, { method: 'POST', body: { body: text } });
    expect((await call(comments, staff)).body).toEqual({
      enabled: false,
      comments: [],
    });
    expect((await say(staff, 'Too early')).body.code).toBe('COMMENTS_OFF');
    await set({ commentsEnabled: true });
    const fromStaff = await say(staff, ' Useful list ');
    expect(fromStaff.status).toBe(201);
    expect(fromStaff.body).toMatchObject({
      authorName: 'Collection Staff',
      body: 'Useful list',
      isAuthor: true,
      canDelete: true,
    });
    expect(fromStaff.body).not.toHaveProperty('userId');
    const fromViewer = await say(viewer, 'Thanks');
    expect(fromViewer.status).toBe(201);
    for (const text of ['  ', 'x'.repeat(2001)])
      expect((await say(staff, text)).status).toBeGreaterThanOrEqual(400);
    const remove = async (actor: string, id: unknown) =>
      (await call(`${comments}/${String(id)}`, actor, { method: 'DELETE' }))
        .status;
    expect(await remove(second, fromStaff.body.id)).toBe(403);
    expect(await remove(staff, fromViewer.body.id)).toBe(403);
    expect(await remove(staff, fromStaff.body.id)).toBe(204);
    expect(await remove(lead, fromViewer.body.id)).toBe(204);
    await say(viewer, 'Still here');
    await set({ commentsEnabled: false });
    expect((await say(viewer, 'Too late')).body.code).toBe('COMMENTS_OFF');
    expect((await call(comments, viewer)).body).toMatchObject({
      enabled: false,
      comments: [{ body: 'Still here', canDelete: true }],
    });

    // A read-only link shows live tool names and categories to anyone.
    const token = crypto.randomUUID();
    expect(
      (
        await call(`${group}/share`, staff, {
          method: 'PUT',
          body: { token },
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(`${group}/share`, lead, { method: 'PUT', body: { token } }))
        .body.shareToken,
    ).toBe(token);
    for (const actor of [staff, second])
      expect((await call(group, actor)).body.shareToken).toBeUndefined();
    const anonymous = async (t: string) => {
      const response = await fetch(`${base}/api/v2/shared-collections/${t}`);
      return {
        status: response.status,
        body: (await response.json()) as object,
      };
    };
    expect(await anonymous(token)).toEqual({
      status: 200,
      body: {
        name: 'Store operations',
        tools: [
          { name: 'Kumasi scanner', category: 'Ops' },
          { name: 'Shared drive', category: 'Ops' },
        ],
      },
    });
    await call(`${group}/share`, lead, {
      method: 'PUT',
      body: { token: null },
    });
    expect((await anonymous(token)).status).toBe(404);

    // Only the owner deletes it, and its items stay in the workspace.
    for (const actor of [staff, second, viewer])
      expect(
        (await call(group, actor, { method: 'DELETE', ifMatch: tag })).status,
      ).toBe(403);
    expect(
      (await call(group, lead, { method: 'DELETE', ifMatch: tag })).status,
    ).toBe(204);
    expect((await call(`${at}/tools/${shared}`, lead)).status).toBe(200);

    // When an owner leaves, the remaining supervisors look after theirs.
    const left = await call(`${at}/collections`, second, {
      method: 'POST',
      body: { name: 'Left behind', color: '#2089fc' },
    });
    const orphan = `${at}/collections/${String(left.body.id)}`;
    const drop = () =>
      call(orphan, lead, { method: 'DELETE', ifMatch: left.etag });
    expect((await drop()).status).toBe(403);
    const people = (await call(`${at}/members`, second)).body.entries as {
      userId: string;
      isYou: boolean;
    }[];
    const self = people.find((person) => person.isYou)!.userId;
    expect(
      (
        await call(`${at}/members/${encodeURIComponent(self)}`, second, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(204);
    expect((await call(orphan, lead)).body.isOwner).toBe(true);
    expect((await drop()).status).toBe(204);
  });

  it('fills a form from pasted text, for editors only, and saves nothing', async () => {
    cookie = '';
    await post(
      'sign-up/email',
      {
        email: `drafts-${crypto.randomUUID()}@example.com`,
        password,
        name: 'Draft Person',
      },
      '192.0.2.131',
    );
    const person = cookie;
    const get = async (path: string, actor = person) =>
      (
        await fetch(`${base}/api/v2/${path}`, { headers: { cookie: actor } })
      ).json();
    const space = (await get('workspaces')).entries[0].id;
    const draft = (body: object, actor = person, id = space) =>
      fetch(`${base}/api/v2/workspaces/${id}/drafts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: actor },
        body: JSON.stringify(body),
      });
    const text = 'Figma Professional, 3 seats. Total USD 45.00 each month.';
    const reply = (object: object, stop = 'end_turn') => ({
      status: 200,
      body: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-6',
        content: [{ type: 'text', text: JSON.stringify(object) }],
        stop_reason: stop,
        stop_sequence: null,
        usage: { input_tokens: 100, output_tokens: 50 },
      },
    });

    expect((await fetch(`${base}/api/v2/me/drafts`)).status).toBe(401);
    expect(await get('me/drafts')).toEqual({ enabled: true });

    answer = reply({
      name: { value: 'Figma', quote: 'Figma Professional' },
      category: 'Design',
      plan: { value: 'Professional', quote: 'Figma Professional' },
      seats: { value: 3, quote: '3 seats' },
      amount: { value: '45.00', quote: 'USD 45.00' },
      currency: { value: 'USD', quote: 'USD 45.00' },
      cycle: { value: 'Monthly', quote: 'each month' },
      // Not in the text: a guess, which is dropped.
      renewal: { value: '2030-01-05', quote: 'renews 5 January' },
    });
    const filled = await draft({ kind: 'subscription', text });
    expect(filled.status).toBe(200);
    expect((await filled.json()).fields).toEqual({
      name: 'Figma',
      category: 'Design',
      plan: 'Professional',
      seats: '3',
      amount: '45.00',
      currency: 'USD',
      cycle: 'Monthly',
    });
    const sent = JSON.parse(asked.at(-1)!.body);
    expect(sent.model).toBe('claude-opus-5-6');
    expect(sent.output_config.effort).toBe('low');
    expect(sent.output_config.format.type).toBe('json_schema');
    expect(sent.fallbacks).toBe('default');
    expect(asked.at(-1)!.headers['anthropic-beta']).toContain(
      'server-side-fallback-2026-07-01',
    );
    expect(JSON.stringify(sent.messages)).toContain(text);
    expect(asked.at(-1)!.headers['x-api-key']).toBe('test-key');
    expect((await get(`workspaces/${space}/subscriptions`)).entries).toEqual(
      [],
    );

    // Bad input and strangers never reach the provider.
    const before = asked.length;
    expect((await draft({ kind: 'subscription', text: 'short' })).status).toBe(
      422,
    );
    expect((await draft({ kind: 'record', text })).status).toBe(422);
    cookie = '';
    await post(
      'sign-up/email',
      {
        email: `stranger-${crypto.randomUUID()}@example.com`,
        password,
        name: 'Stranger',
      },
      '192.0.2.132',
    );
    expect((await draft({ kind: 'tool', text }, cookie)).status).toBe(404);
    expect(asked.length).toBe(before);

    // Provider failures come back as something the person can act on.
    const code = async () => {
      const response = await draft({ kind: 'tool', text });
      return [response.status, (await response.json()).code];
    };
    answer = {
      status: 401,
      body: {
        type: 'error',
        error: { type: 'authentication_error', message: 'invalid x-api-key' },
      },
    };
    expect(await code()).toEqual([503, 'AI_SETUP']);
    answer = {
      status: 529,
      body: {
        type: 'error',
        error: { type: 'overloaded_error', message: 'Overloaded' },
      },
    };
    expect(await code()).toEqual([503, 'AI_BUSY']);
    answer = reply({ nonsense: true });
    expect(await code()).toEqual([422, 'AI_UNREADABLE']);
    answer = reply({}, 'refusal');
    expect(await code()).toEqual([422, 'AI_UNREADABLE']);
  });

  it('emails reminders on the days each person chose', async () => {
    const users: string[] = [];
    const emails: string[] = [];
    for (const [name, ip] of [
      ['Reminder Lead', '192.0.2.121'],
      ['Reminder Staff', '192.0.2.122'],
    ]) {
      cookie = '';
      const address = `${name.replace(' ', '-').toLowerCase()}-${crypto.randomUUID()}@example.com`;
      expect(
        (await post('sign-up/email', { email: address, password, name }, ip))
          .ok,
      ).toBe(true);
      users.push(cookie);
      emails.push(address);
    }
    const [lead, staff] = users;
    const call = async (
      path: string,
      actor: string,
      init: { method?: string; body?: object } = {},
    ) => {
      const response = await fetch(`${base}/api/v2${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': crypto.randomUUID() }
            : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };
    const day = (n: number) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    const workspace = await call('/workspaces', lead, {
      method: 'POST',
      body: { name: 'Reminders Ltd' },
    });
    const at = `/workspaces/${String(workspace.body.id)}`;
    await call(`${at}/branches`, lead, {
      method: 'PUT',
      body: { branches: ['Osu', 'Kumasi'] },
    });
    const invitation = await call(`${at}/invitations`, lead, {
      method: 'POST',
      body: { role: 'Staff', branch: 'Osu' },
    });
    await call('/invitations/accept', staff, {
      method: 'POST',
      body: { token: invitation.body.token },
    });
    const subscription = async (name: string, renewal: string, extra = {}) =>
      (
        await call(`${at}/subscriptions`, lead, {
          method: 'POST',
          body: {
            name,
            category: 'Utilities',
            toolId: null,
            status: 'Active',
            cost: { amount: '10.00', currency: 'USD' },
            cycle: 'Monthly',
            renewal,
            plan: 'Team',
            seats: 1,
            ...extra,
          },
        })
      ).body.id as string;
    const week = await subscription('Weekly reminder suite', day(7));
    const kumasi = await subscription('Kumasi line', day(0), {
      branch: 'Kumasi',
    });

    // Off until the person chooses, with a suggestion; sending is on here.
    expect((await call('/me/reminder-emails', lead)).body).toEqual({
      enabled: false,
      before: [7, 1, 0],
      after: [1],
      sending: true,
    });
    // None for this one, chosen before the emails are on: they go out every
    // second here, so it would be sent before it is switched off.
    expect(
      (
        await call(`${at}/reminder-emails/subscription/${kumasi}`, lead, {
          method: 'PUT',
          body: { mode: 'off', before: [], after: [] },
        })
      ).body,
    ).toEqual({ target: { kind: 'subscription', id: kumasi }, mode: 'off' });
    for (const bad of [
      { enabled: true, before: [1, 2, 3, 4, 5, 6], after: [] },
      { enabled: true, before: [], after: [0] },
      { enabled: true, before: [1, 1], after: [] },
      { enabled: true, before: [91], after: [] },
    ])
      expect(
        (await call('/me/reminder-emails', lead, { method: 'PUT', body: bad }))
          .status,
      ).toBe(422);
    expect(
      (
        await call('/me/reminder-emails', lead, {
          method: 'PUT',
          body: { enabled: true, before: [0, 7], after: [1] },
        })
      ).body,
    ).toMatchObject({ enabled: true, before: [7, 0], after: [1] });

    // Staff can't see the other branch's reminder, and choose days for one they
    // can see.
    expect(
      (
        await call(`${at}/reminder-emails/subscription/${kumasi}`, staff, {
          method: 'PUT',
          body: { mode: 'custom', before: [0], after: [] },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(`${at}/reminder-emails/tool/${week}`, staff, {
          method: 'PUT',
          body: { mode: 'custom', before: [0], after: [] },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(`${at}/reminder-emails/subscription/${week}`, staff, {
          method: 'PUT',
          body: { mode: 'custom', before: [7], after: [] },
        })
      ).status,
    ).toBe(200);
    expect((await call(`${at}/reminder-emails`, staff)).body).toEqual({
      entries: [
        {
          target: { kind: 'subscription', id: week },
          mode: 'custom',
          before: [7],
          after: [],
        },
      ],
    });

    // Both get the renewal due in 7 days, once each; nobody gets the one the
    // lead switched off.
    const ours = () =>
      mails.filter((raw) => raw.includes(emails[0]) || raw.includes(emails[1]));
    for (let i = 0; i < 50 && ours().length < 2; i++)
      await new Promise((resolve) => setTimeout(resolve, 200));
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(ours()).toHaveLength(2);
    for (const address of emails)
      expect(ours().find((raw) => raw.includes(`<${address}>`))).toContain(
        'Subject: Weekly reminder suite: renewal is due in 7 days',
      );
    expect(mails.some((raw) => raw.includes('Kumasi line'))).toBe(false);

    // Back to the defaults: the row goes.
    await call(`${at}/reminder-emails/subscription/${week}`, staff, {
      method: 'PUT',
      body: { mode: 'default', before: [], after: [] },
    });
    expect((await call(`${at}/reminder-emails`, staff)).body).toEqual({
      entries: [],
    });
  }, 30_000);

  it('reminds of the last day to cancel and keeps up with changed records', async () => {
    cookie = '';
    const address = `deadlines-${crypto.randomUUID()}@example.com`;
    await post(
      'sign-up/email',
      { email: address, password, name: 'Deadlines' },
      '192.0.2.123',
    );
    const actor = cookie;
    const call = async (
      path: string,
      init: { method?: string; body?: object; revision?: number } = {},
    ) => {
      const response = await fetch(`${base}/api/v2${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': crypto.randomUUID() }
            : {}),
          ...(init.revision ? { 'if-match': `"${init.revision}"` } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };
    const day = (n: number, from = new Date().toISOString().slice(0, 10)) => {
      const d = new Date(`${from}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    const workspace = await call('/workspaces', {
      method: 'POST',
      body: { name: 'Deadlines Ltd' },
    });
    const at = `/workspaces/${String(workspace.body.id)}`;
    const plan = {
      name: 'Notice suite',
      category: 'Utilities',
      toolId: null,
      status: 'Active',
      cost: { amount: '10.00', currency: 'USD' },
      cycle: 'Monthly',
      renewal: day(37),
      plan: 'Team',
      seats: 1,
    };
    const add = (body: object) =>
      call(`${at}/subscriptions`, { method: 'POST', body });

    for (const [bad, pointer, code] of [
      [{ cancelBy: day(38) }, '/cancelBy', 'afterRenewal'],
      [{ cancelBy: '2027-02-30' }, '/cancelBy', 'invalidDate'],
      [{ trialEnds: '2027-02-30' }, '/trialEnds', 'invalidDate'],
    ] as const) {
      const refused = await add({ ...plan, ...bad });
      expect(refused.status).toBe(422);
      expect(refused.body.errors).toEqual([{ pointer, code }]);
    }
    expect((await add({ ...plan, name: 'Plain' })).body).toMatchObject({
      cancelBy: null,
      trialEnds: null,
      autoRenew: null,
    });
    const created = await add({ ...plan, cancelBy: day(7), autoRenew: true });
    expect(created.body).toMatchObject({
      cancelBy: day(7),
      trialEnds: null,
      autoRenew: true,
    });
    const path = `${at}/subscriptions/${String(created.body.id)}`;

    // An app that doesn't know the fields moves the renewal: they stay, with
    // the same notice. Null clears.
    const later = await call(path, {
      method: 'PUT',
      revision: 1,
      body: { ...plan, renewal: day(38) },
    });
    expect(later.body).toMatchObject({ cancelBy: day(8), autoRenew: true });
    const cleared = await call(path, {
      method: 'PUT',
      revision: 2,
      body: { ...plan, cancelBy: null, autoRenew: null },
    });
    expect(cleared.body).toMatchObject({ cancelBy: null, autoRenew: null });
    await call(path, {
      method: 'PUT',
      revision: 3,
      body: { ...plan, cancelBy: day(7), autoRenew: true },
    });

    // Paying the period moves both dates on; reversing it moves them back.
    const paid = await call(`${path}/settlements`, {
      method: 'POST',
      revision: 4,
      body: { date: day(0), amount: '10.00' },
    });
    expect(paid.status).toBe(201);
    const next = (await call(path)).body as {
      renewal: string;
      cancelBy: string;
    };
    expect(next.renewal > day(37)).toBe(true);
    expect(next.cancelBy).toBe(day(-30, next.renewal));
    expect(
      (
        await call(`${path}/payments/${String(paid.body.id)}/reversals`, {
          method: 'POST',
          revision: 5,
          body: { date: day(0), reason: 'Wrong plan' },
        })
      ).status,
    ).toBe(201);
    expect((await call(path)).body).toMatchObject({
      renewal: day(37),
      cancelBy: day(7),
    });

    // A record whose date is found through its form.
    const form = await call(`${at}/templates`, {
      method: 'POST',
      body: {
        name: 'Licence',
        fields: [
          { id: 'expires', label: 'Expires', kind: 'date', required: true },
        ],
      },
    });
    const licence = {
      name: 'Shop licence',
      category: 'Licence',
      templateId: form.body.id,
      templateVersion: form.body.version,
      values: { expires: day(60) },
      status: 'Complete',
    };
    const record = await call(`${at}/records`, {
      method: 'POST',
      body: licence,
    });
    expect(record.status).toBe(201);

    // Only a trial that ends in 7 days, not the renewal long after it.
    await add({ ...plan, name: 'Trial suite', trialEnds: day(7) });
    await call('/me/reminder-emails', {
      method: 'PUT',
      body: { enabled: true, before: [7], after: [] },
    });
    const ours = () => mails.filter((raw) => raw.includes(address));
    const arrived = async (subject: string) => {
      for (let i = 0; i < 50; i++) {
        if (ours().some((raw) => raw.includes(`Subject: ${subject}`))) return;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      throw new Error(`No email: ${subject}`);
    };
    await arrived('Notice suite: last day to cancel is in 7 days');
    await arrived('Trial suite: trial ends in 7 days');
    // Working out the date is not an edit.
    const path2 = `${at}/records/${String(record.body.id)}`;
    expect((await call(path2)).body).toMatchObject({
      revision: 1,
      updatedAt: record.body.updatedAt,
    });
    expect(ours()).toHaveLength(2);

    // The date kept for the record follows an edit.
    expect(
      (
        await call(path2, {
          method: 'PUT',
          revision: 1,
          body: { ...licence, values: { expires: day(7) } },
        })
      ).status,
    ).toBe(200);
    await arrived('Shop licence: follow-up is due in 7 days');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(ours()).toHaveLength(3);
  });

  it('limits staff to their branch and to work that is theirs', async () => {
    const users: string[] = [];
    for (const [name, ip] of [
      ['Branch Lead', '192.0.2.101'],
      ['Branch Staff', '192.0.2.102'],
    ]) {
      cookie = '';
      const response = await post(
        'sign-up/email',
        {
          email: `${name.replace(' ', '-').toLowerCase()}-${crypto.randomUUID()}@example.com`,
          password,
          name,
        },
        ip,
      );
      expect(response.ok).toBe(true);
      users.push(cookie);
    }
    const [lead, staff] = users;
    const call = async (
      path: string,
      actor: string,
      init: { method?: string; body?: object; ifMatch?: string } = {},
    ) => {
      const response = await fetch(`${base}/api/v2${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: base,
          cookie: actor,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.method === 'POST'
            ? { 'idempotency-key': crypto.randomUUID() }
            : {}),
          ...(init.ifMatch ? { 'if-match': init.ifMatch } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      return {
        status: response.status,
        etag: response.headers.get('etag') ?? '',
        body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    };
    const workspace = await call('/workspaces', lead, {
      method: 'POST',
      body: { name: 'Branches Ltd' },
    });
    const at = `/workspaces/${String(workspace.body.id)}`;
    expect(
      (
        await call(`${at}/branches`, lead, {
          method: 'PUT',
          body: { branches: ['Osu', 'Kumasi'] },
        })
      ).body,
    ).toEqual({ branches: ['Osu', 'Kumasi'] });
    expect(
      (
        await call(`${at}/invitations`, lead, {
          method: 'POST',
          body: { role: 'Staff', branch: 'Accra' },
        })
      ).status,
    ).toBe(422);
    const invitation = await call(`${at}/invitations`, lead, {
      method: 'POST',
      body: {
        role: 'Staff',
        name: 'Branch Staff',
        email: 'Staff@Example.com',
        branch: 'Kumasi',
        department: 'Finance',
      },
    });
    expect((await call(`${at}/invitations`, lead)).body.entries).toMatchObject([
      {
        name: 'Branch Staff',
        email: 'staff@example.com',
        branch: 'Kumasi',
        department: 'Finance',
      },
    ]);
    // A branch with a pending invitation stays.
    expect(
      (
        await call(`${at}/branches`, lead, {
          method: 'PUT',
          body: { branches: ['Osu'] },
        })
      ).status,
    ).toBe(409);
    await call('/invitations/accept', staff, {
      method: 'POST',
      body: { token: invitation.body.token },
    });
    expect(
      (
        (await call('/workspaces', staff)).body.entries as { id: string }[]
      ).find((w) => w.id === workspace.body.id),
    ).toMatchObject({ you: { branch: 'Kumasi', department: 'Finance' } });
    const people = (await call(`${at}/members`, lead)).body.entries as {
      userId: string;
      isYou: boolean;
    }[];
    const leadId = people.find((p) => p.isYou)!.userId;
    const staffId = people.find((p) => !p.isYou)!.userId;
    expect(
      (
        await call(`${at}/members/${staffId}`, lead, {
          method: 'PATCH',
          body: { branch: 'Accra' },
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await call(`${at}/members/${staffId}`, lead, {
          method: 'PATCH',
          body: { branch: 'Osu', department: 'Operations' },
        })
      ).status,
    ).toBe(200);
    const mine = (await call('/workspaces', staff)).body.entries as {
      id: string;
      branches: string[];
      you: object;
    }[];
    expect(mine.find((w) => w.id === workspace.body.id)).toMatchObject({
      branches: ['Osu', 'Kumasi'],
      you: { role: 'Staff', branch: 'Osu', department: 'Operations' },
    });

    const tool = (name: string, extra: object = {}) => ({
      name,
      category: 'Ops',
      access: 'Free',
      status: 'Active',
      ...extra,
    });
    const kumasi = await call(`${at}/tools`, lead, {
      method: 'POST',
      body: tool('Kumasi scanner', { branch: 'Kumasi' }),
    });
    const osu = await call(`${at}/tools`, lead, {
      method: 'POST',
      body: tool('Osu printer', { branch: 'Osu', assigneeId: leadId }),
    });
    await call(`${at}/tools`, lead, {
      method: 'POST',
      body: tool('Shared drive'),
    });
    expect(osu.body).toMatchObject({ branch: 'Osu', assigneeId: leadId });

    // Staff see their branch and unbranched items only.
    const names = async () =>
      ((await call(`${at}/tools`, staff)).body.entries as { name: string }[])
        .map((t) => t.name)
        .sort();
    expect(await names()).toEqual(['Osu printer', 'Shared drive']);
    expect(
      (await call(`${at}/tools/${String(kumasi.body.id)}`, staff)).status,
    ).toBe(404);
    expect(
      (
        await call(`${at}/favorites`, staff, {
          method: 'PUT',
          body: {
            target: { kind: 'tool', id: kumasi.body.id },
            favorite: true,
          },
        })
      ).status,
    ).toBe(404);
    const overview = await call(`${at}/overview`, staff);
    expect(overview.body).toMatchObject({ tools: 2 });

    // Staff work only in their branch, and not on someone else's item.
    expect(
      (
        await call(`${at}/tools`, staff, {
          method: 'POST',
          body: tool('Kumasi van', { branch: 'Kumasi' }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(`${at}/tools`, staff, {
          method: 'POST',
          body: tool('Someone else', { assigneeId: leadId }),
        })
      ).status,
    ).toBe(403);
    const own = await call(`${at}/tools`, staff, {
      method: 'POST',
      body: tool('Osu tablet', { branch: 'Osu', assigneeId: staffId }),
    });
    expect(own.status).toBe(201);
    expect(
      (
        await call(`${at}/tools/${String(osu.body.id)}`, staff, {
          method: 'PUT',
          body: tool('Osu printer 2'),
          ifMatch: osu.etag,
        })
      ).body.code,
    ).toBe('ASSIGNED_ELSEWHERE');

    // So does confirming a renewal.
    const plan = async (extra: object) => {
      const made = await call(`${at}/subscriptions`, lead, {
        method: 'POST',
        body: {
          name: 'Phone line',
          category: 'Ops',
          status: 'Active',
          cost: { amount: '20.00', currency: 'GHS' },
          cycle: 'Monthly',
          renewal: '2027-01-15',
          plan: 'Basic',
          seats: 1,
          ...extra,
        },
      });
      expect(made.status).toBe(201);
      return `${at}/subscriptions/${String(made.body.id)}`;
    };
    const confirm = (path: string, actor: string, revision = 1) =>
      call(`${path}/renewals`, actor, {
        method: 'POST',
        body: { expectedDue: '2027-01-15' },
        ifMatch: `"${revision}"`,
      });
    const elsewhere = await plan({ branch: 'Kumasi' });
    const theirs = await plan({ branch: 'Osu', assigneeId: leadId });
    expect((await confirm(elsewhere, staff)).status).toBe(404);
    expect((await confirm(theirs, staff)).body.code).toBe('ASSIGNED_ELSEWHERE');
    for (const path of [elsewhere, theirs])
      expect((await call(path, lead)).body).toMatchObject({
        renewal: '2027-01-15',
        revision: 1,
      });
    expect((await confirm(await plan({ branch: 'Osu' }), staff)).status).toBe(
      201,
    );
    expect(
      (
        await call(`${at}/archive`, lead, {
          method: 'POST',
          body: {
            action: 'archive',
            targets: [
              {
                kind: 'subscription',
                id: theirs.split('/').at(-1),
                revision: 1,
              },
            ],
          },
        })
      ).status,
    ).toBe(204);
    expect((await confirm(theirs, lead, 2)).body.code).toBe('NOT_ACTIVE');

    // Records follow the same rule.
    const template = await call(`${at}/templates`, lead, {
      method: 'POST',
      body: {
        name: 'Note',
        fields: [{ id: 'note', label: 'Note', kind: 'text', required: false }],
      },
    });
    const note = (branch: string | null) => ({
      name: `Note ${branch ?? 'none'}`,
      category: 'Ops',
      templateId: template.body.id,
      templateVersion: 1,
      status: 'Draft',
      values: { note: 'x' },
      branch,
    });
    const hidden = await call(`${at}/records`, lead, {
      method: 'POST',
      body: note('Kumasi'),
    });
    await call(`${at}/records`, lead, { method: 'POST', body: note(null) });
    expect(
      ((await call(`${at}/records`, staff)).body.entries as unknown[]).length,
    ).toBe(1);
    expect(
      (await call(`${at}/records/${String(hidden.body.id)}`, staff)).status,
    ).toBe(404);

    // The lists of labels follow the same rule.
    const secret = await call(`${at}/tools`, lead, {
      method: 'POST',
      body: tool('Kumasi safe', {
        category: 'Kumasi only',
        department: 'Kumasi vault',
        branch: 'Kumasi',
      }),
    });
    const labels = async (actor: string) =>
      JSON.stringify((await call(`${at}/options`, actor)).body);
    expect(await labels(lead)).toContain('Kumasi only');
    expect(await labels(lead)).toContain('Kumasi vault');
    expect(await labels(staff)).toContain('Ops');
    expect(await labels(staff)).not.toMatch(/Kumasi (only|vault)/);

    // Linking to a hidden item gets the same answer as linking to nothing,
    // but a link a supervisor made survives an edit by staff.
    const line = {
      name: 'Osu line',
      category: 'Ops',
      status: 'Active',
      cost: { amount: '20.00', currency: 'GHS' },
      cycle: 'Monthly',
      renewal: '2027-01-15',
      plan: 'Basic',
      seats: 1,
      branch: 'Osu',
    };
    const link = async (toolId: unknown) => {
      const answer = await call(`${at}/subscriptions`, staff, {
        method: 'POST',
        body: { ...line, toolId },
      });
      return [answer.status, answer.body.code, answer.body.errors];
    };
    const refusal = await link(crypto.randomUUID());
    expect(refusal[0]).toBe(422);
    expect(await link(secret.body.id)).toEqual(refusal);
    const linked = await call(`${at}/subscriptions`, lead, {
      method: 'POST',
      body: { ...line, toolId: secret.body.id },
    });
    const edited = await call(
      `${at}/subscriptions/${String(linked.body.id)}`,
      staff,
      {
        method: 'PUT',
        body: { ...line, seats: 2, toolId: secret.body.id },
        ifMatch: linked.etag,
      },
    );
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ seats: 2, toolId: secret.body.id });
    const relate = async (id: unknown) => {
      const answer = await call(`${at}/records`, staff, {
        method: 'POST',
        body: { ...note('Osu'), related: { kind: 'tool', id } },
      });
      return [answer.status, answer.body.code, answer.body.errors];
    };
    const unknown = await relate(crypto.randomUUID());
    expect(unknown[0]).toBe(422);
    expect(await relate(secret.body.id)).toEqual(unknown);

    // A branch in use stays until it is empty.
    expect(
      (
        await call(`${at}/branches`, lead, {
          method: 'PUT',
          body: { branches: ['Kumasi'] },
        })
      ).body.code,
    ).toBe('BRANCH_IN_USE');
    expect(
      (
        await call(`${at}/branches`, staff, {
          method: 'PUT',
          body: { branches: ['Osu', 'Kumasi', 'Tema'] },
        })
      ).status,
    ).toBe(403);

    // A leaver's tools go to the member who takes over, and so do their
    // records in Trash.
    const trashed = await call(`${at}/records`, lead, {
      method: 'POST',
      body: { ...note('Osu'), name: 'In Trash', assigneeId: staffId },
    });
    const move = (action: string, revision: unknown) =>
      call(`${at}/archive`, lead, {
        method: 'POST',
        body: {
          action,
          targets: [{ kind: 'record', id: trashed.body.id, revision }],
        },
      });
    expect((await move('archive', trashed.body.revision)).status).toBe(204);
    expect(
      (
        await call(`${at}/members/${staffId}?handTo=${leadId}`, lead, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(204);
    expect(
      (await call(`${at}/tools/${String(own.body.id)}`, lead)).body,
    ).toMatchObject({ assigneeId: leadId, branch: 'Osu' });
    const found = async () =>
      (await call(`${at}/records/${String(trashed.body.id)}`, lead)).body;
    expect((await move('restore', (await found()).revision)).status).toBe(204);
    expect(await found()).toMatchObject({ assigneeId: leadId });
  });

  it('seeds all CETECH departments and default categories idempotently', async () => {
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const tags = () =>
      prisma.tag.findMany({
        where: { slug: { startsWith: 'cetech-' } },
        orderBy: { slug: 'asc' },
        select: {
          id: true,
          name: true,
          slug: true,
          kind: true,
          isSystem: true,
        },
      });
    try {
      await seedDatabase();
      const first = await tags();
      await seedDatabase();
      expect(await tags()).toEqual(first);
      expect(first).toHaveLength(18);
      expect(first.map(({ name }) => name).sort()).toEqual(
        [
          'Finance, Accounting & Credit Control',
          'Marketing, E-Commerce & Business Development',
          'Sales & Commercial Operations',
          'Sourcing & Procurement',
          'Operations',
          'Production',
          'Delivery & Logistics',
          'Customer Experience & Support (CES)',
          'Human Resources',
          'Quality Management',
          'Research & Development',
          'Legal & Public Relations',
          'Inventory, Fulfillment & Warehouse Management',
          'Security & Loss Prevention',
          'Information Technology (IT) & Digital Systems',
          'Executive Management',
          'Administration & Facilities Management',
          'Product Management & Merchandising',
        ]
          .map((name) => `${name} - CETECH`)
          .sort(),
      );
      expect(
        first.every((tag) => tag.isSystem && tag.kind === 'DEPARTMENT'),
      ).toBe(true);
      expect(
        await prisma.category.findMany({
          select: { slug: true },
          orderBy: { slug: 'asc' },
        }),
      ).toEqual(
        [
          'ai',
          'business',
          'communication',
          'design',
          'development',
          'e-commerce',
          'other',
          'productivity',
        ].map((slug) => ({ slug })),
      );
      await expect(
        prisma.tag.create({
          data: {
            name: first[0].name.toLowerCase(),
            slug: 'ambiguous-name',
            kind: 'GENERAL',
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    } finally {
      await prisma.$disconnect();
    }
  }, 20_000);

  it('validates, reads and replaces owner tags atomically while preserving collection links', async () => {
    await seedDatabase();
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.TEST_DATABASE_URL!,
      }),
    });
    const category = await prisma.category.findUniqueOrThrow({
      where: { slug: 'productivity' },
    });
    const emails: string[] = [];
    const name = `Tagged tool ${crypto.randomUUID()}`;
    const toolIds: string[] = [];
    let collectionId: string | undefined;
    function request(
      method: string,
      path: string,
      body?: object,
      actor = cookie,
    ) {
      return fetch(`${base}/api/v1${path}`, {
        method,
        headers: {
          cookie: actor,
          origin: base,
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }
    async function register(ip: string) {
      cookie = '';
      const email = `tags-${crypto.randomUUID()}@example.com`;
      emails.push(email);
      expect(
        (
          await post(
            'sign-up/email',
            { email, password, name: 'Tag tester' },
            ip,
          )
        ).status,
      ).toBe(200);
      return cookie;
    }
    async function createTool(body: object) {
      const response = await request('POST', '/tools', body);
      expect(response.status).toBe(201);
      const tool = (await response.json()) as {
        id: string;
        tags: { id: string }[];
      };
      toolIds.push(tool.id);
      return tool;
    }
    try {
      const owner = await register('192.0.2.40');
      expect((await request('GET', '/tags', undefined, '')).status).toBe(401);
      const response = await request('GET', '/tags');
      expect(response.status).toBe(200);
      const catalog = (await response.json()) as {
        id: string;
        name: string;
        slug: string;
        kind: string;
      }[];
      expect(catalog).toHaveLength(18);
      expect(catalog.map((tag) => tag.name)).toEqual(
        catalog.map((tag) => tag.name).sort(),
      );
      const [first, second, third] = catalog;
      expect(first).toEqual({
        id: expect.any(String),
        name: expect.any(String),
        slug: expect.any(String),
        kind: 'DEPARTMENT',
      });

      const fields = { name, accessType: 'FREE', categoryId: category.id };
      expect((await createTool(fields)).tags).toEqual([]);
      const ids = [first.id, second.id];
      const tool = await createTool({ ...fields, tagIds: ids });
      expect(tool.tags).toEqual([first, second]);
      const path = `/tools/${tool.id}`;
      expect(await (await request('GET', '/tools')).json()).toContainEqual(
        expect.objectContaining({ id: tool.id, tags: [first, second] }),
      );
      expect(await (await request('GET', path)).json()).toMatchObject({
        tags: [first, second],
      });
      await expect(
        prisma.toolTag.create({
          data: { toolId: tool.id, tagId: first.id },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });

      for (const tagIds of [
        null,
        first.id,
        ['invalid'],
        [first.id, first.id.toUpperCase()],
        Array.from({ length: 51 }, () => crypto.randomUUID()),
        [first.id, crypto.randomUUID()],
      ]) {
        expect(
          (await request('POST', '/tools', { ...fields, tagIds })).status,
        ).toBe(400);
        expect(
          (await request('PATCH', path, { tagIds, name: 'Must roll back' }))
            .status,
        ).toBe(400);
      }
      expect(await prisma.tool.count({ where: { name } })).toBe(2);
      expect(await (await request('GET', path)).json()).toMatchObject({
        name,
        tags: [first, second],
      });

      const collaborator = await register('192.0.2.41');
      expect(
        (await request('PATCH', path, { tagIds: [third.id] }, collaborator))
          .status,
      ).toBe(404);
      expect((await request('GET', path)).status).toBe(404);
      cookie = owner;
      for (const [body, tags] of [
        [{ description: 'Preserve selections' }, [first, second]],
        [{ tagIds: [...ids, third.id] }, [first, second, third]],
        [{ tagIds: [second.id, third.id] }, [second, third]],
        [{ tagIds: [] }, []],
      ] as const) {
        const updated = await request('PATCH', path, body);
        expect(updated.status).toBe(200);
        expect(await updated.json()).toMatchObject({ tags });
      }

      const replacements = [[first], [second, third]];
      const updates = await Promise.all(
        replacements.map((tags) =>
          request('PATCH', path, { tagIds: tags.map(({ id }) => id) }),
        ),
      );
      for (const [index, updated] of updates.entries()) {
        expect(updated.status).toBe(200);
        expect(await updated.json()).toMatchObject({
          tags: replacements[index],
        });
      }
      const current = (await (await request('GET', path)).json()) as {
        tags: unknown;
      };
      expect(replacements).toContainEqual(current.tags);

      const collection = await request('POST', '/collections', {
        name: 'Tag privacy fixture',
      });
      expect(collection.status).toBe(201);
      collectionId = ((await collection.json()) as { id: string }).id;
      const linked = `/collections/${collectionId}/tools`;
      expect((await request('POST', linked, { toolId: tool.id })).status).toBe(
        201,
      );
      const [summary] = (await (
        await request('GET', linked)
      ).json()) as unknown[];
      expect(summary).toMatchObject({ id: tool.id });
      expect(summary).not.toHaveProperty('tags');
      expect((await request('DELETE', path)).status).toBe(204);
      expect(await prisma.toolTag.count({ where: { toolId: tool.id } })).toBe(
        0,
      );
      expect(
        await prisma.tag.count({ where: { id: { in: [...ids, third.id] } } }),
      ).toBe(3);
      expect(
        await prisma.toolCollectionLink.count({ where: { toolId: tool.id } }),
      ).toBe(0);
    } finally {
      if (collectionId) {
        await prisma.toolCollectionLink.deleteMany({ where: { collectionId } });
        await prisma.collection.deleteMany({ where: { id: collectionId } });
      }
      await prisma.tool.deleteMany({ where: { id: { in: toolIds } } });
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
      await prisma.$disconnect();
    }
  }, 30_000);
});
