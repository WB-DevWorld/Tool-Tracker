import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const deploy = new URL('../', import.meta.url).pathname;
const sha = 'a'.repeat(40);

// Runs a real deploy.sh against stand-ins for docker, git and curl. The
// stand-in containers are never healthy, and the migrations fail on request.
function release(kind, migrations) {
  const root = mkdtempSync(join(tmpdir(), 'migration-first-'));
  try {
    const stack = join(root, 'stack');
    const bin = join(root, 'bin');
    mkdirSync(stack);
    mkdirSync(bin);
    const program = (name, body) => {
      writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    program('docker', `echo "$* tag=\${IMAGE_TAG:-}" >>"${root}/docker.log"
case "$*" in
  *' ps -q '*) echo container ;;
  *' run '*) exit ${migrations === 'fail' ? 1 : 0} ;;
  inspect*) echo unhealthy ;;
esac`);
    program('git', `last="\${@: -1}"
case "$*" in
  ls-remote*) printf '${sha}\\trefs/heads/staging\\n' ;;
  *rev-parse*) echo ${sha} ;;
  clone* | init*) mkdir -p "$last/deploy" && cp -r "${deploy}${kind}-server" "$last/deploy/" ;;
esac`);
    program('curl', `case "$*" in
  *compare*) echo '{"status":"identical"}' ;;
  *check-runs*) echo '{"check_runs":[{"name":"CI required","status":"completed","conclusion":"success"}]}' ;;
  *) exit 1 ;;
esac`);
    program('sleep', ':');
    cpSync(join(deploy, `${kind}-server`, 'deploy.sh'), join(stack, 'deploy.sh'));
    writeFileSync(join(stack, 'backup.sh'), 'exit 0\n');
    writeFileSync(join(stack, 'compose.yaml'), 'old\n');
    writeFileSync(join(stack, 'deploy.log'), 'older\n', { mode: 0o644 });
    writeFileSync(join(stack, '.env'), 'HOST=app.example.com\nIMAGE_TAG=previous\n');
    const { HOST: _, ...env } = process.env;
    const result = spawnSync('bash', ['./deploy.sh', sha, '--yes-production'], {
      cwd: stack,
      encoding: 'utf8',
      env: { ...env, PATH: `${bin}:${process.env.PATH}`, STACK: stack, HEALTH_TRIES: '1' },
    });
    const calls = readFileSync(join(root, 'docker.log'), 'utf8').split('\n');
    return {
      status: result.status,
      output: result.stdout + result.stderr,
      compose: readFileSync(join(stack, 'compose.yaml'), 'utf8'),
      env: readFileSync(join(stack, '.env'), 'utf8'),
      skipped: existsSync(join(stack, '.failed')),
      migrate: calls.findIndex(call => / run .*migrate/.test(call)),
      ups: calls.map((call, index) => ({ call, index })).filter(({ call }) => call.includes(' up -d')),
      calls,
      log: {
        mode: statSync(join(stack, 'deploy.log')).mode & 0o777,
        text: readFileSync(join(stack, 'deploy.log'), 'utf8'),
      },
    };
  } finally {
    rmSync(root, { recursive: true });
  }
}

for (const kind of ['production', 'staging']) {
  test(`${kind}: a failing migration replaces nothing`, () => {
    const run = release(kind, 'fail');
    assert.equal(run.status, 1, run.output);
    assert.match(run.output, /migrations of a{12} failed; nothing was replaced, still on previous/);
    assert.match(run.calls[run.migrate], new RegExp(`--no-deps .*tag=${sha.slice(0, 12)}$`));
    assert.deepEqual(run.ups, []);
    assert.equal(run.compose, 'old\n');
    // The tool's own message can hold a row, so only root reads the log.
    assert.equal(run.log.mode, 0o600);
    assert.match(run.log.text, /^older\n/);
    assert.match(run.env, /^IMAGE_TAG=previous$/m);
    // The staging timer must not try the same commit again every 5 minutes.
    if (kind === 'staging') assert.equal(run.skipped, true);
  });

  test(`${kind}: an unhealthy release goes back without the older migrate step`, () => {
    const run = release(kind, 'pass');
    assert.equal(run.status, 1, run.output);
    assert.equal(run.ups.length, 2);
    assert.ok(run.migrate >= 0 && run.migrate < run.ups[0].index);
    assert.match(run.ups[1].call, /--no-deps postgres api tracker/);
    assert.equal(run.compose, 'old\n');
    assert.match(run.env, /^IMAGE_TAG=previous$/m);
  });
}
