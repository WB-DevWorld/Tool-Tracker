import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';

import { startApi } from './start-api.js';

type Row = Record<string, unknown> & { id: string };

// GET .../snapshot answers what the single lists answer, for each role, and
// says "nothing changed" only when that is true.
describe('workspace snapshot', () => {
  let child: ChildProcess;
  let base: string;
  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL)
      throw new Error(
        'TEST_DATABASE_URL must identify a disposable migrated database',
      );
    ({ base, child } = await startApi({ NODE_ENV: 'production' }));
  }, 30_000);
  afterAll(async () => {
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  });

  async function signUp(name: string, ip: string) {
    const password = crypto.randomUUID();
    const response = await fetch(`${base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: base,
        'x-forwarded-for': ip,
      },
      body: JSON.stringify({
        name,
        email: `${crypto.randomUUID()}@example.com`,
        password,
      }),
    });
    expect(response.ok).toBe(true);
    return response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
  }
  async function call(
    path: string,
    actor: string,
    init: {
      method?: string;
      body?: object;
      revision?: number;
      known?: string;
    } = {},
  ) {
    const response = await fetch(`${base}/api/v2${path}`, {
      method: init.method ?? 'GET',
      headers: {
        origin: base,
        cookie: actor,
        // As a browser and the tracker's server send it.
        'cache-control': 'no-cache',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.method === 'POST'
          ? { 'idempotency-key': crypto.randomUUID() }
          : {}),
        ...(init.revision ? { 'if-match': `"${init.revision}"` } : {}),
        ...(init.known ? { 'if-none-match': init.known } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const text = await response.text();
    return {
      status: response.status,
      etag: response.headers.get('etag') ?? '',
      text,
      body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
    };
  }

  it('gives each member what the lists give them, and an empty 304 while nothing changed', async () => {
    const lead = await signUp('Snap Lead', '192.0.2.201');
    const staff = await signUp('Snap Staff', '192.0.2.202');
    const stranger = await signUp('Snap Stranger', '192.0.2.203');
    const space = await call('/workspaces', lead, {
      method: 'POST',
      body: { name: 'Snapshots Ltd' },
    });
    const at = `/workspaces/${String(space.body.id)}`;
    const make = async (path: string, body: object, revision?: number) => {
      const made = await call(`${at}/${path}`, lead, {
        method: 'POST',
        body,
        revision,
      });
      expect([200, 201, 204]).toContain(made.status);
      return made.body as Row;
    };
    await call(`${at}/branches`, lead, {
      method: 'PUT',
      body: { branches: ['Osu', 'Kumasi'] },
    });
    const invitation = await make('invitations', {
      role: 'Staff',
      branch: 'Kumasi',
    });
    await call('/invitations/accept', staff, {
      method: 'POST',
      body: { token: invitation.token },
    });
    await make('invitations', { role: 'Viewer', name: 'Pending' });

    const tool = (name: string, branch: string | null) =>
      make('tools', {
        name,
        category: 'Design',
        access: 'Free',
        status: 'Active',
        branch,
      });
    const hidden = await tool('Osu only', 'Osu');
    const shared = await tool('Everyone', null);
    const trashed = await tool('In Trash', 'Kumasi');
    await make('archive', {
      action: 'archive',
      targets: [{ kind: 'tool', id: trashed.id, revision: 1 }],
    });
    const plans: Row[] = [];
    for (const branch of ['Osu', 'Kumasi']) {
      const plan = await make('subscriptions', {
        name: `${branch} phones`,
        category: 'Utilities',
        status: 'Active',
        cost: { amount: '250.00', currency: 'GHS' },
        cycle: 'Monthly',
        renewal: '2026-10-31',
        plan: 'Business',
        seats: 3,
        branch,
      });
      await make(
        `subscriptions/${plan.id}/settlements`,
        { date: '2026-10-30', amount: '250.00' },
        1,
      );
      plans.push(plan);
    }
    const fields = [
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
    ];
    const template = await make('templates', {
      key: 'team-recurring',
      name: 'Recurring expense',
      fields,
    });
    const own = await make('templates', {
      name: 'One record only',
      fields,
      recordOnly: true,
    });
    const records: Row[] = [];
    for (const [branch, form] of [
      ['Osu', template],
      ['Kumasi', template],
      ['Kumasi', own],
    ] as const) {
      const record = await make('records', {
        name: `${branch} rent`,
        category: 'Rent',
        templateId: form.id,
        templateVersion: 1,
        status: 'Complete',
        branch,
        values: {
          currency: 'GHS',
          basis: 'Exact',
          amount: '100.00',
          due: '2026-10-31',
        },
      });
      records.push(record);
      if (form === template)
        await make(
          `records/${record.id}/settlements`,
          { date: '2026-10-30', amount: '100.00' },
          1,
        );
    }
    // The records above stay on version 1.
    await make(
      `templates/${template.id}/versions`,
      { name: 'Recurring expense', fields: fields.slice(0, 3) },
      1,
    );
    for (const listed of [true, false]) {
      const group = await make('collections', {
        name: listed ? 'Listed' : 'Private',
        color: '#2089fc',
        listed,
      });
      for (const item of [hidden, shared])
        await call(`${at}/collections/${group.id}/items`, lead, {
          method: 'PUT',
          body: { target: { kind: 'tool', id: item.id }, included: true },
        });
      await call(`${at}/collections/${group.id}/share`, lead, {
        method: 'PUT',
        body: { token: crypto.randomUUID() },
      });
    }
    const star = (actor: string, id: string, favorite = true) =>
      call(`${at}/favorites`, actor, {
        method: 'PUT',
        body: { target: { kind: 'tool', id }, favorite },
      });
    await star(lead, hidden.id);
    await star(staff, shared.id);

    const sorted = (rows: unknown) =>
      [...(rows as Row[])].sort((a, b) => a.id.localeCompare(b.id));
    const list = async (path: string, actor: string) =>
      sorted((await call(`${at}/${path}`, actor)).body.entries);
    for (const actor of [lead, staff]) {
      const { status, body } = await call(`${at}/snapshot`, actor);
      expect(status).toBe(200);
      const starred: string[] = [];
      for (const kind of ['tools', 'subscriptions', 'records']) {
        const all = [
          ...(await list(kind, actor)),
          ...(await list(`${kind}?archived=true`, actor)),
        ];
        expect(sorted(body[kind])).toEqual(sorted(all));
        starred.push(
          ...(await list(`${kind}?favorite=true`, actor)).map((x) => x.id),
        );
      }
      expect(body.favorites).toEqual(starred);
      for (const [kind, key] of [
        ['subscriptions', 'payments'],
        ['records', 'recordPayments'],
      ]) {
        const lines: Row[] = [];
        for (const item of body[kind] as Row[])
          lines.push(...(await list(`${kind}/${item.id}/payments`, actor)));
        expect(sorted(body[key])).toEqual(sorted(lines));
      }
      expect(sorted(body.templates)).toEqual(await list('templates', actor));
      expect(sorted(body.collections)).toEqual(
        await list('collections', actor),
      );
      expect(body.members).toEqual(
        (await call(`${at}/members`, actor)).body.entries,
      );
      // Older and record-only versions that visible records use.
      const versions = body.templateVersions as (Row & { version: number })[];
      expect(versions.map((x) => x.id).sort()).toEqual(
        [template.id, own.id].sort(),
      );
      for (const version of versions)
        expect(version).toEqual(
          (await call(`${at}/templates/${version.id}/versions/1`, actor)).body,
        );
    }

    const forLead = await call(`${at}/snapshot`, lead);
    const forStaff = await call(`${at}/snapshot`, staff);
    expect(forLead.body.invitations).toEqual(
      (await call(`${at}/invitations`, lead)).body.entries,
    );
    expect(forLead.body.activity).toEqual(
      (await call(`${at}/activity?limit=50`, lead)).body.entries,
    );
    // Staff get nothing from the other branch, and nothing for supervisors.
    for (const secret of [hidden.id, plans[0].id, records[0].id])
      expect(forStaff.text).not.toContain(secret);
    expect(forStaff.text).not.toContain('@example.com');
    expect(forStaff.text).not.toContain('shareToken');
    expect(forStaff.body).not.toHaveProperty('invitations');
    expect(forStaff.body).not.toHaveProperty('activity');

    // Only a member reads it, and a known tag opens nothing to others.
    for (const known of [undefined, forLead.etag]) {
      expect((await call(`${at}/snapshot`, stranger, { known })).status).toBe(
        404,
      );
      expect((await call(`${at}/snapshot`, '', { known })).status).toBe(401);
    }
    expect(
      (await call(`${at}/snapshot`, staff, { known: forLead.etag })).status,
    ).toBe(200);

    // Nothing changed, then one change of every kind.
    let known = forStaff.etag;
    const unchanged = async () => {
      const again = await call(`${at}/snapshot`, staff, { known });
      expect([again.status, again.text]).toEqual([304, '']);
    };
    const changed = async () => {
      const next = await call(`${at}/snapshot`, staff, { known });
      expect(next.status).toBe(200);
      known = next.etag;
      await unchanged();
    };
    await unchanged();
    await star(staff, shared.id, false);
    await changed();
    const staffId = (forLead.body.members as (Row & { userId: string })[]).find(
      (x) => !x.isYou,
    )!.userId;
    await call(`${at}/members/${staffId}`, lead, {
      method: 'PATCH',
      body: { department: 'Finance' },
    });
    await changed();
    await make(
      `subscriptions/${plans[1].id}/settlements`,
      { date: '2026-11-29', amount: '50.00' },
      2,
    );
    await changed();
    // A change staff can't see tells them nothing.
    await make(
      `subscriptions/${plans[0].id}/settlements`,
      { date: '2026-11-29', amount: '50.00' },
      2,
    );
    await unchanged();
    await call(`${at}/members/${staffId}`, lead, {
      method: 'PATCH',
      body: { branch: 'Osu' },
    });
    await changed();
    await call(`${at}/members/${staffId}`, lead, { method: 'DELETE' });
    expect((await call(`${at}/snapshot`, staff, { known })).status).toBe(404);

    // A link to an item of another branch is given; one to a deleted item is
    // not, because it could not be saved again.
    const reader = await signUp('Snap Reader', '192.0.2.204');
    const second = await make('invitations', {
      role: 'Staff',
      branch: 'Kumasi',
    });
    await call('/invitations/accept', reader, {
      method: 'POST',
      body: { token: second.token },
    });
    const links: Row[] = [];
    for (const target of [hidden, trashed])
      links.push(
        await make('records', {
          name: 'Linked',
          category: 'Rent',
          templateId: template.id,
          templateVersion: 1,
          status: 'Draft',
          values: {},
          related: { kind: 'tool', id: target.id },
        }),
      );
    expect(
      (
        await call(`${at}/tools/${trashed.id}`, lead, {
          method: 'DELETE',
          revision: 2,
        })
      ).status,
    ).toBe(204);
    const seen = (await call(`${at}/snapshot`, reader)).body.records as Row[];
    expect(
      links.map((link) => seen.find((row) => row.id === link.id)?.related),
    ).toEqual([{ kind: 'tool', id: hidden.id }, null]);

    // A personal workspace has no team parts.
    const personal = (
      (await call('/workspaces', staff)).body.entries as Row[]
    )[0];
    const mine = await call(`/workspaces/${personal.id}/snapshot`, staff);
    expect(mine.body).toEqual({
      tools: [],
      subscriptions: [],
      payments: [],
      records: [],
      recordPayments: [],
      favorites: [],
      templates: [],
      templateVersions: [],
      collections: [],
    });
  }, 30_000);
});
