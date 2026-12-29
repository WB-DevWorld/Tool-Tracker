import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';

import { startApi } from './start-api.js';

// Every /api/v2 route, asked by everyone who must be refused. A new route
// fails this file until it is listed here with the answer each person gets.

type Person =
  | 'lead' // Supervisor, made everything below
  | 'elsewhere' // Staff of another branch than the items
  | 'colleague' // Staff of the same branch; the items are Kofi's
  | 'viewer' // Viewer of the same branch
  | 'former' // was Staff, removed
  | 'stranger'; // never a member
type Answer = number | 'ok';
type Row = {
  route: string;
  // What staff of another branch, a colleague and a viewer are told. People
  // outside the workspace always get 404 and signed-out visitors 401.
  team: [elsewhere: Answer, colleague: Answer, viewer: Answer];
  body?: () => object;
  // The item whose revision goes in If-Match.
  match?: string;
  query?: string;
  // Proves that the request itself is good: what the supervisor is told.
  lead?: Answer;
};

const json = 'application/json';
const HIDDEN = 'Accra only';

describe('who may use each route', () => {
  let base: string;
  let child: ChildProcess;
  const cookies = {} as Record<Person | 'kofi', string>;
  // Values for the {placeholders} in routes.
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    ({ base, child } = await startApi({}));
  }, 60_000);
  afterAll(async () => {
    if (child?.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  });

  let address = 0;
  async function signUp(name: string) {
    const response = await fetch(`${base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: {
        'content-type': json,
        origin: base,
        'x-forwarded-for': `198.51.100.${++address}`,
      },
      body: JSON.stringify({
        name,
        password: crypto.randomUUID(),
        email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      }),
    });
    expect(response.status).toBe(200);
    return response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
  }

  async function call(
    cookie: string | undefined,
    method: string,
    path: string,
    init: { body?: object; ifMatch?: string } = {},
  ) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        origin: base,
        ...(cookie ? { cookie } : {}),
        ...(init.body ? { 'content-type': json } : {}),
        ...(method === 'POST'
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
      text,
      body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
    };
  }

  // Something the supervisor does while setting up; it must work.
  async function made(
    path: string,
    body: object,
    ifMatch?: string,
    method = 'POST',
  ) {
    const answer = await call(cookies.lead, method, path, { body, ifMatch });
    expect([path, answer.status, answer.status < 300 || answer.body]).toEqual([
      path,
      answer.status,
      true,
    ]);
    return answer;
  }

  const fill = (route: string, extra: Record<string, string> = {}) =>
    route.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = extra[name] ?? ids[name];
      if (!value) throw new Error(`No value for ${name}`);
      return value;
    });

  const inAccra = (name: string) => ({
    name: `${HIDDEN} ${name}`,
    category: `${HIDDEN} category`,
    department: `${HIDDEN} department`,
    branch: 'Accra',
  });
  const tool = () => ({
    ...inAccra('tool'),
    access: 'Licensed',
    status: 'Active',
  });
  const subscription = () => ({
    ...inAccra('subscription'),
    status: 'Active',
    cost: { amount: '100.00', currency: 'GHS' },
    cycle: 'Monthly',
    renewal: '2027-01-31',
    plan: 'Team',
    seats: 1,
  });
  const record = () => ({
    ...inAccra('record'),
    templateId: ids.templateId,
    templateVersion: 1,
    status: 'Complete',
    values: {
      currency: 'GHS',
      basis: 'Exact',
      amount: '100.00',
      due: '2027-01-31',
    },
  });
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
  const paid = () => new Date().toISOString().slice(0, 10);
  const target = (kind: string, id: string) => ({ kind, id });

  const W = '/api/v2/workspaces/{workspaceId}';
  const T = `${W}/tools`;
  const S = `${W}/subscriptions`;
  const S1 = `${S}/{subscriptionId}`;
  const R = `${W}/records`;
  const R1 = `${R}/{recordId}`;
  const C = `${W}/collections`;
  const C1 = `${C}/{collectionId}`;

  // In the order the supervisor carries them out at the end.
  const rows: Row[] = [
    { route: `GET ${W}/overview`, team: ['ok', 'ok', 'ok'] },
    { route: `GET ${W}/options`, team: ['ok', 'ok', 'ok'] },
    { route: `GET ${W}/snapshot`, team: ['ok', 'ok', 'ok'] },
    { route: `GET ${W}/activity`, team: ['ok', 'ok', 'ok'] },
    { route: `GET ${W}/members`, team: ['ok', 'ok', 'ok'] },
    { route: `GET ${W}/reminder-emails`, team: ['ok', 'ok', 'ok'] },

    { route: `GET ${T}`, team: ['ok', 'ok', 'ok'] },
    { route: `POST ${T}`, team: [403, 'ok', 403], body: tool },
    { route: `GET ${T}/{toolId}`, team: [404, 'ok', 'ok'] },
    {
      route: `PUT ${T}/{toolId}`,
      team: [404, 403, 403],
      body: tool,
      match: `${T}/{toolId}`,
    },

    { route: `GET ${S}`, team: ['ok', 'ok', 'ok'] },
    { route: `POST ${S}`, team: [403, 'ok', 403], body: subscription },
    { route: `GET ${S1}`, team: [404, 'ok', 'ok'] },
    {
      route: `PUT ${S1}`,
      team: [404, 403, 403],
      body: subscription,
      match: S1,
    },
    { route: `GET ${S1}/payments`, team: [404, 'ok', 'ok'] },
    { route: `GET ${S1}/renewals`, team: [404, 'ok', 'ok'] },
    {
      route: `POST ${S1}/payments/{paymentId}/reversals`,
      team: [403, 403, 403],
      body: () => ({ date: paid(), reason: 'Entered twice' }),
      match: S1,
    },
    {
      route: `POST ${S1}/payments`,
      team: [403, 403, 403],
      body: () => ({
        date: paid(),
        amount: { amount: '5.00', currency: 'GHS' },
      }),
      match: S1,
    },
    {
      route: `POST ${S1}/renewals`,
      team: [404, 403, 403],
      body: () => ({ expectedDue: '2027-01-31' }),
      match: S1,
    },
    {
      route: `POST ${S1}/settlements`,
      team: [403, 403, 403],
      body: () => ({ date: paid(), amount: '40.00' }),
      match: S1,
    },

    { route: `GET ${W}/templates`, team: ['ok', 'ok', 'ok'] },
    {
      route: `POST ${W}/templates`,
      team: [403, 403, 403],
      body: () => ({ name: 'Visit', fields }),
    },
    { route: `GET ${W}/templates/{templateId}`, team: ['ok', 'ok', 'ok'] },
    {
      route: `GET ${W}/templates/{templateId}/versions/{version}`,
      team: ['ok', 'ok', 'ok'],
    },

    { route: `GET ${R}`, team: ['ok', 'ok', 'ok'] },
    { route: `POST ${R}`, team: [403, 'ok', 403], body: record },
    { route: `GET ${R1}`, team: [404, 'ok', 'ok'] },
    { route: `GET ${R1}/revisions`, team: [404, 'ok', 'ok'] },
    { route: `GET ${R1}/payments`, team: [404, 'ok', 'ok'] },
    {
      route: `POST ${R1}/payments/{recordPaymentId}/reversals`,
      team: [404, 403, 403],
      body: () => ({ date: paid(), reason: 'Entered twice' }),
      match: R1,
    },
    {
      route: `PUT ${R1}`,
      team: [404, 403, 403],
      body: record,
      match: R1,
    },
    {
      route: `POST ${R1}/settlements`,
      team: [404, 403, 403],
      body: () => ({ date: paid(), amount: '40.00' }),
      match: R1,
    },
    {
      route: `POST ${R1}/reviews`,
      team: [404, 403, 403],
      body: () => ({ action: 'Submit' }),
      match: R1,
    },
    {
      route: `POST ${W}/templates/{templateId}/versions`,
      team: [403, 403, 403],
      body: () => ({ name: 'Expense', fields }),
      match: `${W}/templates/{templateId}`,
    },
    {
      route: `PUT ${W}/templates/{templateId}/archived`,
      team: [403, 403, 403],
      body: () => ({ archived: true }),
      match: `${W}/templates/{templateId}`,
    },

    // The collection is not listed, so only supervisors know of it. The one
    // with comments is listed: every member reads it and may comment.
    { route: `GET ${C}`, team: ['ok', 'ok', 'ok'] },
    {
      route: `POST ${C}`,
      team: [403, 403, 403],
      body: () => ({ name: 'Third', color: '#112233' }),
    },
    { route: `GET ${C1}`, team: [404, 404, 404] },
    {
      route: `PUT ${C1}`,
      team: [404, 404, 404],
      body: () => ({ name: 'Renamed', color: '#112233' }),
      match: C1,
    },
    {
      route: `PUT ${C1}/share`,
      team: [404, 404, 404],
      body: () => ({ token: crypto.randomUUID() }),
    },
    {
      route: `PUT ${C1}/items`,
      team: [404, 404, 404],
      body: () => ({ target: target('tool', ids.toolId), included: true }),
    },
    {
      route: `GET ${C}/{listedId}/comments`,
      team: ['ok', 'ok', 'ok'],
    },
    {
      route: `POST ${C}/{listedId}/comments`,
      team: ['ok', 'ok', 'ok'],
      body: () => ({ body: 'Seen' }),
    },
    {
      route: `DELETE ${C}/{listedId}/comments/{commentId}`,
      team: [403, 403, 403],
    },
    { route: `DELETE ${C1}`, team: [404, 404, 404], match: C1 },

    {
      route: `PUT ${W}/favorites`,
      team: [404, 'ok', 'ok'],
      body: () => ({ target: target('tool', ids.toolId), favorite: true }),
    },
    {
      route: `PUT ${W}/reminder-emails/{kind}/{targetId}`,
      team: [404, 'ok', 'ok'],
      body: () => ({ mode: 'off', before: [], after: [] }),
    },
    {
      route: `POST ${W}/archive`,
      team: [404, 403, 403],
      body: () => ({
        action: 'archive',
        targets: [{ ...target('tool', ids.toolId), revision: 0 }],
      }),
      match: `${T}/{toolId}`,
    },
    // Items in Trash already.
    {
      route: `DELETE ${T}/{oldToolId}`,
      team: [404, 403, 403],
      match: `${T}/{oldToolId}`,
    },
    {
      route: `DELETE ${S}/{oldSubscriptionId}`,
      team: [404, 403, 403],
      match: `${S}/{oldSubscriptionId}`,
    },
    {
      route: `DELETE ${R}/{oldRecordId}`,
      team: [404, 403, 403],
      match: `${R}/{oldRecordId}`,
    },

    // Fill from text is off here, which people who may use it are told.
    {
      route: `POST ${W}/drafts`,
      team: [503, 503, 403],
      body: () => ({ kind: 'tool', text: 'A tool we pay for' }),
      lead: 503,
    },

    { route: `GET ${W}/invitations`, team: [403, 403, 403] },
    {
      route: `POST ${W}/invitations`,
      team: [403, 403, 403],
      body: () => ({ role: 'Supervisor' }),
    },
    {
      route: `DELETE ${W}/invitations/{invitationId}`,
      team: [403, 403, 403],
    },
    {
      route: `PUT ${W}/branches`,
      team: [403, 403, 403],
      body: () => ({ branches: ['Accra', 'Kumasi', 'Tamale'] }),
    },
    {
      route: `PATCH ${W}/members/{userId}`,
      team: [403, 403, 403],
      body: () => ({ role: 'Supervisor' }),
    },
    { route: `DELETE ${W}/members/{userId}`, team: [403, 403, 403] },
  ];

  // Routes outside a workspace: about the person asking, or open to all.
  const personal = [
    'GET /api/v2/workspaces',
    'POST /api/v2/workspaces',
    'POST /api/v2/invitations/accept',
    'GET /api/v2/me/deletion',
    'PUT /api/v2/me/deletion',
    'DELETE /api/v2/me/deletion',
    'GET /api/v2/me/drafts',
    'GET /api/v2/me/reminder-emails',
    'PUT /api/v2/me/reminder-emails',
  ];
  const open = [
    'GET /api/v2/health',
    'GET /api/v2/shared-collections/{token}',
    'POST /api/v2/browser-errors',
  ];
  // These need a file store; attachments.e2e-spec.ts asks as the same people.
  const files = [
    `GET ${W}/attachments`,
    `POST ${W}/attachments`,
    `GET ${W}/attachments/{attachmentId}/content`,
    `DELETE ${W}/attachments/{attachmentId}`,
  ];
  // Other names for the same place, so one table can hold several items.
  const same: Record<string, string> = {
    listedId: 'collectionId',
    oldToolId: 'toolId',
    oldSubscriptionId: 'subscriptionId',
    oldRecordId: 'recordId',
    recordPaymentId: 'paymentId',
  };

  async function ask(row: Row, cookie?: string, workspaceId?: string) {
    const [method, route] = row.route.split(' ');
    let body = row.body?.();
    // The present revision, so that only the person can be what's wrong.
    const etag = row.match
      ? (await call(cookies.lead, 'GET', fill(row.match))).etag
      : undefined;
    if (row.route.endsWith('/archive') && body && 'targets' in body) {
      const targets = body.targets as object[];
      const revision = Number(etag?.replaceAll('"', ''));
      body = { ...body, targets: targets.map((t) => ({ ...t, revision })) };
    }
    return call(
      cookie,
      method,
      fill(route, workspaceId ? { workspaceId } : {}),
      { body, ifMatch: etag },
    );
  }
  const said = (status: number, expected: Answer) =>
    expected === 'ok' && status >= 200 && status < 300 ? 'ok' : status;

  // What the refused requests were after.
  async function state() {
    const paths = [
      `${T}/{toolId}`,
      `${T}/{oldToolId}`,
      S1,
      `${S1}/payments`,
      `${S1}/renewals`,
      `${S}/{oldSubscriptionId}`,
      R1,
      `${R1}/payments`,
      `${R}/{oldRecordId}`,
      C1,
      `${W}/templates`,
      `${W}/members`,
      `${W}/invitations`,
    ];
    return Promise.all(
      paths.map(async (path) => {
        const answer = await call(cookies.lead, 'GET', fill(path));
        expect([path, answer.status]).toEqual([path, 200]);
        return [path, answer.body];
      }),
    );
  }

  it('lists every route of /api/v2', async () => {
    const { routes } = (await import(
      new URL('../../../deploy/scripts/docs-check.mjs', import.meta.url).href
    )) as { routes: (source: string) => string[] };
    const source = new URL('../src/', import.meta.url);
    const names = (await readdir(source, { recursive: true })).filter((name) =>
      name.endsWith('.controller.ts'),
    );
    const inCode = (
      await Promise.all(
        names.map(async (name) =>
          routes(await readFile(new URL(name, source), 'utf8')),
        ),
      )
    )
      .flat()
      .filter((route) => route.includes(' /api/v2/'));
    const listed = [
      ...rows.map((row) =>
        row.route.replace(
          /\{(\w+)\}/g,
          (_, name: string) => `{${same[name] ?? name}}`,
        ),
      ),
      ...personal,
      ...open,
      ...files,
    ];
    expect(inCode.length).toBeGreaterThan(60);
    expect(listed.sort()).toEqual(inCode.sort());
  });

  it('sets up a team, its items and the people who must be refused', async () => {
    for (const name of [
      'lead',
      'elsewhere',
      'colleague',
      'viewer',
      'former',
      'stranger',
      'kofi',
    ] as const)
      cookies[name] = await signUp(name[0].toUpperCase() + name.slice(1));
    ids.workspaceId = String(
      (await made('/api/v2/workspaces', { name: 'Branches Ltd' })).body.id,
    );
    const at = fill(W);
    await made(
      `${at}/branches`,
      { branches: ['Accra', 'Kumasi'] },
      undefined,
      'PUT',
    );
    for (const [name, role, branch] of [
      ['elsewhere', 'Staff', 'Kumasi'],
      ['colleague', 'Staff', 'Accra'],
      ['viewer', 'Viewer', 'Accra'],
      ['former', 'Staff', 'Accra'],
      ['kofi', 'Staff', 'Accra'],
    ] as const) {
      const invitation = await made(`${at}/invitations`, { role, branch });
      const joined = await call(
        cookies[name],
        'POST',
        '/api/v2/invitations/accept',
        { body: { token: invitation.body.token } },
      );
      expect(joined.status).toBe(200);
    }
    const members = (await call(cookies.lead, 'GET', `${at}/members`)).body
      .entries as { userId: string; name: string }[];
    const userId = (name: string) =>
      members.find((member) => member.name === name)!.userId;
    ids.userId = userId('Kofi');
    const assigneeId = ids.userId;
    ids.invitationId = String(
      (await made(`${at}/invitations`, { role: 'Staff' })).body.id,
    );
    ids.templateId = String(
      (
        await made(`${at}/templates`, {
          key: 'team-recurring',
          name: 'Expense',
          fields,
        })
      ).body.id,
    );
    ids.version = '1';
    for (const [name, list, input] of [
      ['tool', 'tools', tool],
      ['subscription', 'subscriptions', subscription],
      ['record', 'records', record],
    ] as const) {
      const [first, second] = [
        await made(`${at}/${list}`, { ...input(), assigneeId }),
        await made(`${at}/${list}`, { ...input(), assigneeId }),
      ];
      ids[`${name}Id`] = String(first.body.id);
      const old = String(second.body.id);
      ids[`old${name[0].toUpperCase()}${name.slice(1)}Id`] = old;
      await made(`${at}/archive`, {
        action: 'archive',
        targets: [{ ...target(name, old), revision: 1 }],
      });
    }
    ids.kind = 'subscription';
    ids.targetId = ids.subscriptionId;
    ids.paymentId = String(
      (
        await made(
          fill(`${S1}/payments`),
          { date: paid(), amount: { amount: '20.00', currency: 'GHS' } },
          '"1"',
        )
      ).body.id,
    );
    ids.recordPaymentId = String(
      (
        await made(
          fill(`${R1}/settlements`),
          { date: paid(), amount: '20.00' },
          (await call(cookies.lead, 'GET', fill(R1))).etag,
        )
      ).body.id,
    );
    ids.collectionId = String(
      (
        await made(`${at}/collections`, {
          name: `${HIDDEN} collection`,
          color: '#112233',
        })
      ).body.id,
    );
    ids.listedId = String(
      (
        await made(`${at}/collections`, {
          name: 'For everyone',
          color: '#112233',
          listed: true,
          commentsEnabled: true,
        })
      ).body.id,
    );
    await made(
      fill(`${C}/{listedId}/items`),
      { target: target('tool', ids.toolId), included: true },
      undefined,
      'PUT',
    );
    ids.commentId = String(
      (await made(fill(`${C}/{listedId}/comments`), { body: 'Hello' })).body.id,
    );
    const removed = await call(
      cookies.lead,
      'DELETE',
      `${at}/members/${userId('Former')}`,
    );
    expect(removed.status).toBe(204);
  }, 60_000);

  it('refuses everyone who may not, on every route, and changes nothing', async () => {
    const before = await state();
    const wrong: string[] = [];
    const check = (
      who: string,
      row: Row,
      answer: { status: number },
      expected: Answer,
    ) => {
      if (said(answer.status, expected) !== expected)
        wrong.push(
          `${row.route}: ${who} got ${answer.status}, expected ${expected}`,
        );
    };
    const own = (
      (await call(cookies.stranger, 'GET', '/api/v2/workspaces')).body
        .entries as { id: string }[]
    )[0].id;
    for (const row of rows) {
      check('a signed-out visitor', row, await ask(row), 401);
      check('a stranger', row, await ask(row, cookies.stranger), 404);
      check('a former member', row, await ask(row, cookies.former), 404);
      // The team's items, asked for through the stranger's own workspace.
      const [, route] = row.route.split(' ');
      if (/\{(?!workspaceId|version|kind)\w+\}/.test(route)) {
        const { status } = await ask(row, cookies.stranger, own);
        if (status < 400 || status >= 500)
          wrong.push(`${row.route}: through another workspace got ${status}`);
      }
      for (const [i, who] of (
        ['elsewhere', 'colleague', 'viewer'] as const
      ).entries()) {
        const answer = await ask(row, cookies[who]);
        check(who, row, answer, row.team[i]);
        // Nothing of the Accra branch may show elsewhere, whatever is asked.
        const seen = [
          HIDDEN,
          ids.toolId,
          ids.subscriptionId,
          ids.recordId,
          ids.collectionId,
        ].filter((text) => answer.text.includes(text));
        if (who === 'elsewhere' && seen.length)
          wrong.push(`${row.route}: ${who} was shown ${seen.join(', ')}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(await state()).toEqual(before);
  }, 120_000);

  it('asks for sign-in on personal routes and shows each person only their own', async () => {
    for (const route of personal) {
      const [method, path] = route.split(' ');
      const { status } = await call(
        undefined,
        method,
        path,
        method === 'GET' ? {} : { body: {} },
      );
      expect([route, status]).toEqual([route, 401]);
    }
    for (const who of ['stranger', 'former'] as const) {
      const { text } = await call(cookies[who], 'GET', '/api/v2/workspaces');
      expect(text).not.toContain(ids.workspaceId);
    }
    const unknown = await call(
      undefined,
      'GET',
      `/api/v2/shared-collections/${crypto.randomUUID()}`,
    );
    expect(unknown.status).toBe(404);
  });

  // Without this, a request refused for being malformed would look safe.
  it('lets the supervisor do every one of them', async () => {
    const wrong: string[] = [];
    for (const row of rows) {
      const answer = await ask(row, cookies.lead);
      const expected = row.lead ?? 'ok';
      if (said(answer.status, expected) !== expected)
        wrong.push(`${row.route}: ${answer.status} ${answer.text}`);
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});
