// A private, self-contained local installation. No production env or npm install required.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';
import { smokeTest } from './smoke-test.mjs';

process.chdir(resolve(import.meta.dirname, '../..'));
const action = process.argv[2];
const file = '.env.checkpoint';
assert.ok(['up', 'resume', 'stop', 'verify', 'status'].includes(action),
  'Expected up, resume, stop, status or verify');
if (action === 'up' && !existsSync(file)) {
  const secret = () => randomBytes(32).toString('hex');
  const id = randomBytes(6).toString('hex');
  writeFileSync(file, 'ID=' + id + '\nDB_KEY=' + secret() + '\nSESSION_KEY=' + secret() + '\n',
    { flag: 'wx', mode: 0o600 });
}
const { ID, DB_KEY, SESSION_KEY } = parseEnv(readFileSync(file, 'utf8'));
assert.match(ID, /^[a-f0-9]{12}$/);
for (const key of [DB_KEY, SESSION_KEY]) assert.match(key, /^[a-f0-9]{64}$/);
const project = 'tooltrack-local-' + ID;
const port = process.env.CHECKPOINT_PORT || '3100';
assert.ok(/^\d{4,5}$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535);
const env = {
  ...process.env, CHECKPOINT_PORT: port, WEB_ORIGIN: 'http://localhost:' + port,
  API_IMAGE: project + '-api:local', WEB_IMAGE: project + '-web:local',
  POSTGRES_USER: 'tooltrack', POSTGRES_PASSWORD: DB_KEY, POSTGRES_DB: 'tooltrack',
  DATABASE_URL: 'postgresql://tooltrack:' + DB_KEY + '@postgres:5432/tooltrack',
  BETTER_AUTH_SECRET: SESSION_KEY,
};
function docker(...args) {
  execFileSync('docker', args, { env, stdio: 'inherit' });
}
function compose(...args) {
  docker('compose', '--env-file', file, '-p', project, '-f', 'deploy/dokploy/compose.yaml',
    '-f', 'deploy/checkpoint.compose.yaml', ...args);
}
if (action === 'stop') compose('stop');
else if (action === 'status') compose('ps', '-a');
else {
  if (action === 'up') {
    if (process.env.GITHUB_ACTIONS === 'true' && process.argv[3] === '--verified-images') {
      for (const service of ['api', 'web']) docker('tag', 'tooltrack-' + service + ':verify', project + '-' + service + ':local');
    } else {
      for (const service of ['api', 'web']) docker('build', '-f', 'apps/' + service + '/Dockerfile', '-t', project + '-' + service + ':local', '.');
    }
  }
  if (action !== 'verify') compose('up', '-d', '--wait', '--wait-timeout', '180', '--pull', 'missing');
  await smokeTest('http://127.0.0.1:' + port, { allowHttp: true });
  console.log('ToolTrack is ready at ' + env.WEB_ORIGIN);
}
