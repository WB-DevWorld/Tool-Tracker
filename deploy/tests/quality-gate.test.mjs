import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkGate, QUESTIONS } from '../scripts/quality-gate.mjs';

const body = (overrides = {}) => QUESTIONS.map((id) => overrides[id] ?? `- ${id} Name: N/A — documentation only`).join('\n');

test('a complete gate passes and counts results', () => {
  const result = checkGate(body({ Q05: '- Q05 Correctness: Verified — payments.service.spec retry test', Q06: '- Q06 Inclusion: Unknown — manual check next' }));
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.deepEqual(result.counts, { Verified: 1, Failed: 0, Unknown: 1, 'N/A': 8 });
});

test('the unedited template fails because notes are empty', () => {
  const template = readFileSync('.github/pull_request_template.md', 'utf8');
  const result = checkGate(template);
  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 10);
});

test('missing, duplicate, unknown result and Failed without a finding are rejected', () => {
  const lines = body({ Q02: '', Q03: '- Q03 Journey: Passed — looks fine', Q04: '- Q04 States: Failed — pending looked done' });
  const result = checkGate(lines + '\n- Q01 Need: Verified — duplicate line');
  assert.equal(result.ok, false);
  const text = result.errors.join('\n');
  assert.match(text, /Q01: answered more than once/);
  assert.match(text, /Q02: missing/);
  assert.match(text, /Q03: result "Passed"/);
  assert.match(text, /Q04: a Failed result must name its EA- finding/);
  assert.equal(checkGate(body({ Q04: '- Q04 States: Failed — EA-002 still open' })).ok, true);
});

test('lines inside HTML comments are ignored', () => {
  assert.equal(checkGate(`<!--\n${body()}\n-->`).ok, false);
});

test('the command line reads a pull request event and exempts Dependabot', () => {
  const dir = mkdtempSync(join(tmpdir(), 'quality-gate-'));
  try {
    const run = (pr) => {
      const file = join(dir, 'event.json');
      writeFileSync(file, JSON.stringify({ pull_request: pr }));
      return spawnSync(process.execPath, ['deploy/scripts/quality-gate.mjs', '--event', file], { encoding: 'utf8' });
    };
    assert.equal(run({ body: body(), user: { login: 'someone' } }).status, 0);
    assert.equal(run({ body: '', user: { login: 'someone' } }).status, 1);
    assert.equal(run({ body: '', user: { login: 'dependabot[bot]' } }).status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
