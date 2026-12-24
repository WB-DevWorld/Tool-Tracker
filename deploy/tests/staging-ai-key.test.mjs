import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../staging-server/set-ai-key.sh', import.meta.url));
const compose = readFileSync(new URL('../staging-server/compose.yaml', import.meta.url), 'utf8');
const key = 'sk-ant-api03-Not_a-real-key';

// Runs the script in a throwaway stack, with stand-ins for curl and docker
// that record what they were given.
function run({ input = '', args = [], env = 'IMAGE_TAG=abc', status = '200', composeFile = compose }) {
  const stack = mkdtempSync(join(tmpdir(), 'staging-ai-key-'));
  const read = name => (existsSync(join(stack, name)) ? readFileSync(join(stack, name), 'utf8') : '');
  try {
    writeFileSync(join(stack, 'compose.yaml'), composeFile);
    writeFileSync(join(stack, '.env'), env);
    writeFileSync(join(stack, 'curl'), `#!/bin/sh\necho "$@" >curl.args\ncat >curl.stdin\nprintf %s ${status}\n`);
    writeFileSync(join(stack, 'docker'), '#!/bin/sh\necho "$@" >docker.args\n');
    chmodSync(join(stack, 'curl'), 0o755);
    chmodSync(join(stack, 'docker'), 0o755);
    const result = spawnSync('bash', [script, ...args], {
      input, encoding: 'utf8', env: { ...process.env, STACK: stack, PATH: `${stack}:${process.env.PATH}` },
    });
    return {
      code: result.status, output: result.stdout + result.stderr, env: read('.env'),
      mode: statSync(join(stack, '.env')).mode & 0o777,
      curlArgs: read('curl.args'), curlInput: read('curl.stdin'), docker: read('docker.args'),
    };
  } finally {
    rmSync(stack, { recursive: true });
  }
}

test('the staging API is given the key', () => {
  assert.match(compose, /ANTHROPIC_API_KEY: \$\{ANTHROPIC_API_KEY:-\}/);
});

test('a good key replaces the old one, is never shown, and restarts only the API', () => {
  const result = run({ input: `${key}\r\n`, env: 'ANTHROPIC_API_KEY=old\nHOST=staging.example.com' });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.env, `HOST=staging.example.com\nANTHROPIC_API_KEY=${key}\n`);
  assert.equal(result.mode, 0o600);
  assert.ok(result.curlInput.includes(key));
  assert.ok(!(result.output + result.curlArgs + result.docker).includes(key));
  assert.match(result.docker, /^compose up .*--no-deps.* api$/m);
});

test('a refused, unchecked or mistyped key changes nothing', () => {
  for (const options of [
    { input: `${key}\n`, status: '401' },
    { input: `${key}\n`, status: '000' },
    { input: 'hello\n' },
    { input: '\n' },
    { input: `${key}\n`, composeFile: 'services: {}\n' },
  ]) {
    const result = run(options);
    assert.equal(result.code, 1);
    assert.match(result.output, /Nothing was changed/);
    assert.equal(result.env, 'IMAGE_TAG=abc');
    assert.equal(result.docker, '');
  }
});

test('off removes the key', () => {
  const result = run({ args: ['off'], env: `IMAGE_TAG=abc\nANTHROPIC_API_KEY=${key}\n` });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.env, 'IMAGE_TAG=abc\n');
  assert.equal(result.curlArgs, '');
  assert.match(result.output, /off/);
});
