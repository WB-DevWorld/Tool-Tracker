import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../src/generated/prisma/client.js';
import { startApi } from './start-api.js';

const DAY = 86_400_000;
type Status = {
  days: number;
  removing: boolean;
  request: { requestedAt: string; removeAfter: string } | null;
  handOver: { id: string; name: string }[];
};
type Person = { id: string; email: string; cookie: string };

// Invented people only. One API has removing off, as it ships; a second one,
// started later on the same database, has it on.
describe('deleting an account', () => {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
  let base: string;
  let child: ChildProcess;

  const start = async (env: Record<string, string>) => {
    ({ base, child } = await startApi({ NODE_ENV: 'test', ...env }));
  };
  const stop = async () => {
    if (child?.exitCode !== null) return;
    child.kill();
    await once(child, 'exit');
  };
  beforeAll(() => start({}), 30_000);
  afterAll(async () => {
    await stop();
    await prisma.$disconnect();
  });

  async function call<T = Record<string, unknown>>(
    who: Person | undefined,
    method: string,
    path: string,
    body?: object,
    revision?: number,
  ) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        // The second API has another port, which is part of its address.
        origin: base,
        ...(who ? { cookie: who.cookie } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(method === 'POST'
          ? { 'idempotency-key': crypto.randomUUID() }
          : {}),
        ...(revision ? { 'if-match': `"${revision}"` } : {}),
      },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : {}) as T,
    };
  }
  async function made(
    who: Person,
    path: string,
    body: object,
    method = 'POST',
  ) {
    const answer = await call(who, method, path, body);
    expect([path, answer.status < 300 || answer.body]).toEqual([path, true]);
    return String(answer.body.id);
  }
  async function signUp(name: string): Promise<Person> {
    const email = `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`;
    const response = await fetch(`${base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ name, email, password: crypto.randomUUID() }),
    });
    expect(response.status).toBe(200);
    const { user } = (await response.json()) as { user: { id: string } };
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    return { id: user.id, email, cookie };
  }
  const deletion = (who: Person, method = 'GET') =>
    call<Status>(who, method, '/api/v2/me/deletion');
  const personal = async (who: Person) =>
    (
      await call<{ entries: { id: string }[] }>(
        who,
        'GET',
        '/api/v2/workspaces',
      )
    ).body.entries[0].id;
  async function join(lead: Person, team: string, who: Person, role = 'Staff') {
    const invited = await call(
      lead,
      'POST',
      `/api/v2/workspaces/${team}/invitations`,
      { role, name: 'Full Name', email: who.email },
    );
    await made(who, '/api/v2/invitations/accept', {
      token: invited.body.token,
    });
  }
  const tool = { category: 'Other', access: 'Free', status: 'Active' };
  // As if the person had asked long enough ago.
  const letTimePass = (who: Person) =>
    prisma.accountDeletion.update({
      where: { userId: who.id },
      data: { removeAfter: new Date(Date.now() - 1000) },
    });
  async function until(check: () => Promise<boolean>) {
    for (let i = 0; i < 100; i++) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('It did not happen in time');
  }
  const removed = (who: Person) =>
    until(async () => {
      const row = await prisma.accountDeletion.findUnique({
        where: { userId: who.id },
      });
      return !!row?.finishedAt;
    });

  it('keeps a request, its date and the account until removing is on', async () => {
    const ama = await signUp('Ama');
    expect((await deletion(ama)).body).toEqual({
      days: 30,
      removing: false,
      request: null,
      handOver: [],
    });
    const asked = await deletion(ama, 'PUT');
    expect(asked.status).toBe(200);
    const { requestedAt, removeAfter } = asked.body.request!;
    expect(Date.parse(removeAfter) - Date.parse(requestedAt)).toBe(30 * DAY);
    // Asking twice, even at once, keeps the first date.
    const again = await Promise.all([
      deletion(ama, 'PUT'),
      deletion(ama, 'PUT'),
    ]);
    for (const { body } of again) expect(body).toEqual(asked.body);

    // Everything still works while they wait.
    const own = await personal(ama);
    await made(ama, `/api/v2/workspaces/${own}/tools`, {
      ...tool,
      name: 'Figma',
    });
    await letTimePass(ama);
    await stop();
    await start({ ACCOUNT_REMOVAL_EVERY_MS: '100' });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect((await deletion(ama)).body.request).not.toBeNull();

    expect((await deletion(ama, 'DELETE')).body.request).toBeNull();
    expect((await deletion(ama, 'DELETE')).status).toBe(200);
    expect(
      await prisma.accountDeletion.count({ where: { userId: ama.id } }),
    ).toBe(0);
  }, 40_000);

  it('removes the person, and leaves the team its work', async () => {
    await stop();
    await start({ ACCOUNT_REMOVAL: 'on', ACCOUNT_REMOVAL_EVERY_MS: '200' });
    const [kofi, esi, yaw] = [
      await signUp('Kofi'),
      await signUp('Esi'),
      await signUp('Yaw'),
    ];
    const own = await personal(kofi);
    const alone = await made(kofi, '/api/v2/workspaces', { name: 'Only me' });
    const team = await made(esi, '/api/v2/workspaces', { name: 'Harbor' });
    await join(esi, team, kofi);
    for (const workspace of [own, alone, team])
      await made(kofi, `/api/v2/workspaces/${workspace}/tools`, {
        ...tool,
        name: 'Canva',
        assigneeId: kofi.id,
      });
    // A record in each, because records and templates hold on to each other.
    for (const [workspace, author] of [
      [own, kofi],
      [team, esi],
    ] as const) {
      const at = `/api/v2/workspaces/${workspace}`;
      const templateId = await made(author, `${at}/templates`, {
        name: 'Visit',
        fields: [{ id: 'note', label: 'Note', kind: 'text', required: false }],
      });
      await made(kofi, `${at}/records`, {
        name: 'Visit one',
        category: 'Other',
        templateId,
        templateVersion: 1,
        status: 'Complete',
        values: {},
        assigneeId: kofi.id,
      });
    }
    const list = await made(esi, `/api/v2/workspaces/${team}/collections`, {
      name: 'Shared',
      color: '#112233',
      listed: true,
      commentsEnabled: true,
    });
    await made(
      kofi,
      `/api/v2/workspaces/${team}/collections/${list}/comments`,
      { body: 'We use this daily' },
    );
    await made(
      kofi,
      '/api/v2/me/reminder-emails',
      { enabled: true, before: [1], after: [] },
      'PUT',
    );
    // The first app's data.
    // One of the seeded categories, so other tests still find only those.
    const { id: categoryId } = await prisma.category.upsert({
      where: { slug: 'other' },
      create: { name: 'Other', slug: 'other' },
      update: {},
    });
    const oldTool = await prisma.tool.create({
      data: { userId: kofi.id, name: 'Old', accessType: 'FREE', categoryId },
    });
    const mine = await prisma.collection.create({
      data: { userId: kofi.id, name: 'Old' },
    });
    const theirs = await prisma.collection.create({
      data: { userId: yaw.id, name: 'Yaw keeps this', visibility: 'PUBLIC' },
    });
    const yawsTool = await prisma.tool.create({
      data: { userId: yaw.id, name: 'Kept', accessType: 'FREE', categoryId },
    });
    await prisma.toolCollectionLink.createMany({
      data: [
        { toolId: oldTool.id, collectionId: mine.id, addedByUserId: kofi.id },
        {
          toolId: yawsTool.id,
          collectionId: theirs.id,
          addedByUserId: kofi.id,
        },
      ],
    });
    await prisma.collectionComment.create({
      data: {
        collectionId: theirs.id,
        userId: kofi.id,
        authorName: 'Kofi',
        body: 'Hello',
      },
    });

    // Not a day early.
    await deletion(kofi, 'PUT');
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect((await deletion(kofi)).status).toBe(200);
    await letTimePass(kofi);
    await removed(kofi);

    expect((await deletion(kofi)).status).toBe(401);
    expect(await prisma.user.count({ where: { id: kofi.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: kofi.id } })).toBe(0);
    expect(await prisma.account.count({ where: { userId: kofi.id } })).toBe(0);
    expect(
      await prisma.workspace.count({ where: { id: { in: [own, alone] } } }),
    ).toBe(0);
    expect(
      await prisma.workspaceRecord.count({ where: { workspaceId: own } }),
    ).toBe(0);
    expect(await prisma.tool.count({ where: { userId: kofi.id } })).toBe(0);
    expect(await prisma.collection.count({ where: { userId: kofi.id } })).toBe(
      0,
    );

    // The team keeps its work, unassigned, and never sees the name again.
    const at = `/api/v2/workspaces/${team}`;
    const members = await call(esi, 'GET', `${at}/members`);
    expect(members.body.entries).toHaveLength(1);
    for (const kind of ['tools', 'records']) {
      const { entries } = (
        await call<{ entries: { assigneeId: string | null }[] }>(
          esi,
          'GET',
          `${at}/${kind}`,
        )
      ).body;
      expect(entries.map((entry) => entry.assigneeId)).toEqual([null]);
    }
    const comments = await call(
      esi,
      'GET',
      `${at}/collections/${list}/comments`,
    );
    expect(JSON.stringify(comments.body)).toContain('We use this daily');
    expect(JSON.stringify(comments.body)).toContain('Former user');

    // Someone else's data is as it was.
    expect(await prisma.tool.count({ where: { id: yawsTool.id } })).toBe(1);
    const links = await prisma.toolCollectionLink.findMany({
      where: { collectionId: { in: [mine.id, theirs.id] } },
    });
    expect(links.map((link) => [link.toolId, link.addedByUserId])).toEqual([
      [yawsTool.id, null],
    ]);

    // Look in every table for the name, the address and the ID.
    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    const holding = async (text: string) => {
      const found: string[] = [];
      for (const { name } of tables) {
        const [{ count }] = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
          `SELECT count(*) FROM "${name}" AS t WHERE t::text LIKE $1`,
          `%${text}%`,
        );
        if (count) found.push(name);
      }
      return found.sort();
    };
    expect(await holding(kofi.email)).toEqual([]);
    // What stays is the team's history, under an ID that names nobody.
    expect(await holding(kofi.id)).toEqual([
      'account_deletions',
      'workspace_activity',
      'workspace_collection_comments',
      'workspace_invitations',
      'workspace_record_handovers',
      'workspace_record_revisions',
      'workspace_records',
      'workspace_tools',
    ]);
  }, 40_000);

  it('never leaves a team without a supervisor', async () => {
    const [lead, member] = [await signUp('Lead'), await signUp('Member')];
    const team = await made(lead, '/api/v2/workspaces', { name: 'Quay' });
    await deletion(lead, 'PUT');
    // Someone joins while the request waits, so the team is no longer theirs
    // alone.
    await join(lead, team, member);
    expect((await deletion(lead)).body.handOver).toEqual([
      { id: team, name: 'Quay' },
    ]);
    await letTimePass(lead);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect((await deletion(lead)).status).toBe(200);
    expect(
      (await call(member, 'GET', `/api/v2/workspaces/${team}/members`)).body
        .entries,
    ).toHaveLength(2);

    // Someone who asks in that position is told what to do first.
    await deletion(lead, 'DELETE');
    const refused = await call(lead, 'PUT', '/api/v2/me/deletion');
    expect([refused.status, refused.body.code]).toEqual([
      409,
      'LAST_SUPERVISOR',
    ]);

    const handed = await call(
      lead,
      'PATCH',
      `/api/v2/workspaces/${team}/members/${member.id}`,
      { role: 'Supervisor' },
    );
    expect(handed.status).toBe(200);
    expect((await deletion(lead, 'PUT')).body.handOver).toEqual([]);
    await letTimePass(lead);
    await removed(lead);
    expect(
      (await call(member, 'GET', `/api/v2/workspaces/${team}/members`)).body
        .entries,
    ).toHaveLength(1);
  }, 40_000);

  it('keeps a workspace until its files are gone', async () => {
    const adwoa = await signUp('Adwoa');
    const own = await personal(adwoa);
    const file = await prisma.workspaceAttachment.create({
      data: {
        workspaceId: own,
        targetKind: 'TOOL',
        targetId: crypto.randomUUID(),
        name: 'receipt.pdf',
        bytes: 1,
        sha256: '0'.repeat(64),
        createdById: adwoa.id,
        idempotencyKey: crypto.randomUUID(),
      },
    });
    await deletion(adwoa, 'PUT');
    await letTimePass(adwoa);
    await until(
      async () => !(await prisma.user.count({ where: { id: adwoa.id } })),
    );
    const left = await prisma.workspaceAttachment.findUnique({
      where: { id: file.id },
    });
    expect(left?.removedAt).not.toBeNull();
    expect(await prisma.workspace.count({ where: { id: own } })).toBe(1);
    // What the file clean-up does once DonLoft has let go of the file.
    await prisma.workspaceAttachment.delete({ where: { id: file.id } });
    await removed(adwoa);
    expect(await prisma.workspace.count({ where: { id: own } })).toBe(0);
  }, 40_000);
});
