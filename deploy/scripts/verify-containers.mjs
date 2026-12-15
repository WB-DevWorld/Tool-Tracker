import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { smokeTest } from './smoke-test.mjs';

const directory = mkdtempSync(join(tmpdir(), 'tooltrack-test-'));
const project = `tooltrack-test-${crypto.randomUUID().slice(0, 8)}`;
const password = crypto.randomUUID();
const file = resolve('deploy/dokploy/compose.yaml');
const override = join(directory, 'ports.yaml');
writeFileSync(override, 'services:\n  web:\n    ports: ["127.0.0.1::3000"]\n');
const env = { ...process.env,
  WEB_IMAGE: process.env.WEB_IMAGE ?? 'tooltrack-web:verify',
  API_IMAGE: process.env.API_IMAGE ?? 'tooltrack-api:verify',
  WEB_ORIGIN: 'http://localhost:3000', POSTGRES_USER: 'ci', POSTGRES_DB: 'tooltrack_ci',
  POSTGRES_PASSWORD: password, DATABASE_URL: `postgresql://ci:${password}@postgres:5432/tooltrack_ci`,
  BETTER_AUTH_SECRET: crypto.randomUUID() + crypto.randomUUID(),
};
function docker(args, options = {}) { return execFileSync('docker', args, { env, encoding: 'utf8', ...options }); }
const composeArgs = ['compose', '-p', project, '-f', file, '-f', override];
function compose(args, options) { return docker([...composeArgs, ...args], options); }
try {
  compose(['config', '--quiet']);
  compose(['up', '-d', '--wait', '--wait-timeout', '180'], { stdio: 'inherit' });
  const slugs = () => docker(['exec', compose(['ps', '-q', 'postgres']).trim(),
    'psql', '-U', 'ci', '-d', 'tooltrack_ci', '-tAc',
    'SELECT slug FROM categories ORDER BY slug']).trim().split('\n');
  const expectedSlugs = ['ai', 'business', 'communication', 'design',
    'development', 'e-commerce', 'other', 'productivity'];
  assert.deepEqual(slugs(), expectedSlugs, 'Initial deployment must seed all eight categories');
  compose(['run', '--rm', 'migrate'], { stdio: 'inherit' });
  assert.deepEqual(slugs(), expectedSlugs, 'Running migration/seed twice must not duplicate categories');
  const apiContainer = compose(['ps', '-q', 'api']).trim();
  const postgresContainer = compose(['ps', '-q', 'postgres']).trim();
  for (const id of [apiContainer, postgresContainer]) {
    const published = JSON.parse(docker(['inspect', id, '--format', '{{json .NetworkSettings.Ports}}']));
    assert.ok(Object.values(published ?? {}).every(value => value === null), 'Private services must not publish ports');
  }
  assert.equal(docker(['inspect', apiContainer, '--format', '{{.Config.User}}']).trim(), 'node');
  assert.equal(docker(['network', 'inspect', `${project}_database`, '--format', '{{.Internal}}']).trim(), 'true');
  const port = compose(['port', 'web', '3000']).trim().split(':').at(-1);
  const base = `http://127.0.0.1:${port}`;
  await smokeTest(base, { allowHttp: true });
  let cookie = '';
  const email = `container-${crypto.randomUUID()}@example.com`;
  const userPassword = crypto.randomUUID() + 'Aa1!';
  async function auth(path, body) {
    const response = await fetch(`${base}/api/auth/${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: env.WEB_ORIGIN, cookie },
      body: JSON.stringify(body),
    });
    assert.ok(response.ok, `Auth ${path} returned ${response.status}`);
    if (response.headers.getSetCookie().length) cookie = response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    return response;
  }
  await auth('sign-up/email', { email, password: userPassword, name: 'Disposable test' });
  assert.equal((await fetch(`${base}/api/v1/session`, { headers: { cookie } })).status, 200);
  const revokedCookie = cookie;
  await auth('sign-out', {});
  assert.equal((await fetch(`${base}/api/v1/session`, { headers: { cookie: revokedCookie } })).status, 401);
  cookie = '';
  assert.equal((await fetch(`${base}/api/v1/session`)).status, 401);
  await auth('sign-in/email', { email, password: userPassword });
  assert.equal((await fetch(`${base}/api/v1/session`, { headers: { cookie } })).status, 200);
  const api = async (path, payload) => {
    const response = await fetch(base + '/api/v1/' + path, {
      method: payload ? 'POST' : 'GET', headers: { cookie, origin: env.WEB_ORIGIN, 'content-type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    assert.ok(response.ok, path + ' returned ' + response.status);
    return response.json();
  };
  const [category] = await api('categories');
  const [department] = await api('tags');
  const tool = await api('tools', { name: 'Recovery sample', categoryId: category.id,
    tagIds: [department.id], accessType: 'FREE' });
  const group = await api('collections', { name: 'Recovery collection' });
  assert.equal(group.visibility, 'PRIVATE');
  await api('collections/' + group.id + '/tools', { toolId: tool.id });
  assert.equal((await api('collections/' + group.id + '/tools'))[0].id, tool.id);
  await auth('sign-out', {});
  const db = compose(['ps', '-q', 'postgres']).trim();
  const backup = docker(['exec', db, 'pg_dump', '-U', 'ci', '-d', 'tooltrack_ci', '-Fc'], { encoding: 'buffer' });
  docker(['exec', db, 'createdb', '-U', 'ci', 'restore_verification']);
  docker(['exec', '-i', db, 'pg_restore', '-U', 'ci', '-d', 'restore_verification', '--exit-on-error', '--no-owner'], { input: backup });
  const restored = docker(['exec', db, 'psql', '-U', 'ci', '-d', 'restore_verification', '-tAc', 'SELECT count(*) FROM "user"']);
  assert.ok(Number(restored.trim()) >= 1, 'Restored users missing');
  const sample = database => docker(['exec', db, 'psql', '-U', 'ci', '-d', database, '-tAc',
    'SELECT t.id, c.id, tt."tagId" FROM tools t JOIN tool_tags tt ON tt."toolId"=t.id JOIN tool_collection_links l ON l."toolId"=t.id JOIN collections c ON c.id=l."collectionId" WHERE t."userId"=c."userId" AND c.visibility=\'PRIVATE\' ORDER BY t.id']).trim();
  const expected = [tool.id, group.id, department.id].join('|');
  assert.equal(sample('restore_verification'), expected);
  compose(['restart', 'postgres', 'api', 'web'], { stdio: 'inherit' });
  compose(['up', '-d', '--wait', '--wait-timeout', '180'], { stdio: 'inherit' });
  const persisted = docker(['exec', db, 'psql', '-U', 'ci', '-d', 'tooltrack_ci', '-tAc', 'SELECT count(*) FROM "user"']);
  assert.equal(persisted, restored);
  assert.equal(sample('tooltrack_ci'), expected);
  console.log('PASS tool, tag and private collection relationship survived restore and restart');
  const restartedPort = compose(['port', 'web', '3000']).trim().split(':').at(-1);
  await smokeTest(`http://127.0.0.1:${restartedPort}`, { allowHttp: true });
  console.log('PASS container auth lifecycle, database persistence, restart and disposable restore');
} catch (error) {
  compose(['logs', '--no-color', '--tail', '100'], { stdio: 'inherit' });
  throw error;
} finally {
  // The random project is created only by this test; never accepts an operator project name.
  assert.match(project, /^tooltrack-test-[a-f0-9-]{8}$/);
  compose(['down', '--volumes', '--remove-orphans'], { stdio: 'inherit' });
  rmSync(directory, { recursive: true, force: true });
}
