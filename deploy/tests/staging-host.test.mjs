import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = new URL('../staging-server/', import.meta.url);
const compose = readFileSync(new URL('compose.yaml', folder), 'utf8');
const script = readFileSync(new URL('deploy.sh', folder), 'utf8');

// The two HOST lines of deploy.sh, run next to a given .env.
function checkedHost(env, HOST) {
  const stack = mkdtempSync(join(tmpdir(), 'staging-host-'));
  try {
    writeFileSync(join(stack, '.env'), env);
    const lines = script.split('\n').filter(line => line.startsWith('HOST='));
    assert.equal(lines.length, 2);
    const { HOST: _, ...clean } = process.env;
    return execFileSync('bash', ['-euo', 'pipefail', '-c', `${lines.join('\n')}\nprintf %s "$HOST"`],
      { cwd: stack, encoding: 'utf8', env: HOST ? { ...clean, HOST } : clean });
  } finally {
    rmSync(stack, { recursive: true });
  }
}

test('the staging route and the health check use the same address', () => {
  const rules = [...compose.matchAll(/\.rule: Host\(`\$\{HOST:-([^}]+)\}`\)/g)].map(match => match[1]);
  assert.equal(rules.length, 2);
  assert.equal(new Set(rules).size, 1);
  assert.equal(checkedHost('IMAGE_TAG=abc\n'), rules[0]);
  assert.equal(checkedHost('IMAGE_TAG=abc\nHOST=\n'), rules[0]);
  assert.equal(checkedHost('WEB_ORIGIN=https://old.example\nHOST=staging.example.com\n'), 'staging.example.com');
  assert.equal(checkedHost('HOST=staging.example.com\n', 'other.example.com'), 'other.example.com');
});
