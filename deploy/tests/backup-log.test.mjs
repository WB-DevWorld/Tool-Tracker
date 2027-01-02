import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = name => fileURLToPath(new URL(`../production-server/${name}`, import.meta.url));
const row = 'ama@example.com';

// A throwaway stack whose database refuses to restore and names the row.
function stack(use) {
  const dir = mkdtempSync(join(tmpdir(), 'backup-log-'));
  const command = (name, body) => {
    writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  try {
    writeFileSync(join(dir, '.env'), 'POSTGRES_USER=u\nPOSTGRES_DB=d\nBACKUP_REMOTE=r:\nBACKUP_PASSPHRASE_FILE=pass\n');
    writeFileSync(join(dir, 'pass'), 'x');
    command('docker', `case "$*" in *pg_restore*) echo "pg_restore: error: ${row}" >&2; exit 3;; esac`);
    command('rclone', '[ "$1" != lsf ] || echo tooltrack-20260101T000000Z.dump.enc');
    command('sha256sum', ':');
    command('openssl', 'while [ $# -gt 1 ]; do [ "$1" != -out ] || : >"$2"; shift; done');
    return use(dir, { ...process.env, STACK: dir, PATH: `${dir}:${process.env.PATH}` });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const name of ['backup.sh', 'check-offsite.sh']) {
  test(`${name} fails on a refused row without repeating it`, () => stack((dir, env) => {
    const { status, stdout, stderr } = spawnSync('bash', [kit(name)], { env, encoding: 'utf8' });
    assert.equal(status, 1);
    assert.match(stderr, /doesn't restore \(pg_restore ended with 3\)/);
    assert.ok(!(stdout + stderr).includes(row));
  }));
}

for (const [when, existing] of [['a new', false], ['an existing', true]]) {
  test(`the hourly backup leaves ${when} log readable for its owner only`, () => stack((dir, env) => {
    const log = join(dir, 'backup.log');
    copyFileSync(kit('backup.sh'), join(dir, 'backup.sh'));
    chmodSync(join(dir, 'backup.sh'), 0o755);
    if (existing) { writeFileSync(log, ''); chmodSync(log, 0o644); }
    const line = readFileSync(kit('backup.cron'), 'utf8').split('\n').find(text => /^\d/.test(text));
    const command = line.replace(/^(\S+\s+){5}root /, '')
      .replaceAll('/opt/tooltrack-v03-production', dir).replaceAll('/opt/tooltrack-watch/watch.sh', 'true');
    spawnSync('bash', ['-c', `umask 022; ${command}`], { env, encoding: 'utf8' });
    assert.match(readFileSync(log, 'utf8'), /can't be read \(pg_restore ended with 3\)/);
    assert.ok(!readFileSync(log, 'utf8').includes(row));
    assert.equal(statSync(log).mode & 0o777, 0o600);
  }));
}

test('only a backup that reached the storage counts as a good one', () => stack((dir, env) => {
  const run = () => spawnSync('bash', [kit('backup.sh'), '--quick'], { env, encoding: 'utf8' }).status;
  const good = join(dir, 'backups/.last-good');
  writeFileSync(join(dir, 'docker'), '#!/bin/bash\n:\n');
  writeFileSync(join(dir, 'rclone'), '#!/bin/bash\nexit 1\n');
  assert.equal(run(), 1);
  assert.ok(!existsSync(good));
  writeFileSync(join(dir, 'rclone'), '#!/bin/bash\n:\n');
  assert.equal(run(), 0);
  assert.ok(existsSync(good));
}));

test('one backup a day also goes to the daily folder, and old copies that stay are no failure', () => stack((dir, env) => {
  const calls = join(dir, 'calls');
  const run = () => {
    writeFileSync(calls, '');
    const { status, stderr } = spawnSync('bash', [kit('backup.sh'), '--quick'], { env, encoding: 'utf8' });
    return { status, stderr, kept: readFileSync(calls, 'utf8').match(/(?<=^copy backups r:\/)\w+/gm) };
  };
  writeFileSync(join(dir, 'docker'), '#!/bin/bash\n:\n');
  writeFileSync(join(dir, 'rclone'), `#!/bin/bash\necho "$*" >>${calls}\n[ "$1" != delete ]\n`);
  const first = run();
  assert.equal(first.status, 0);
  assert.match(first.stderr, /old copies in r:\/hourly could not be removed/);
  assert.deepEqual(first.kept, ['hourly', 'daily']);
  assert.deepEqual(run().kept, ['hourly']);
  writeFileSync(join(dir, 'backups/.last-daily'), '2026-01-01\n');
  assert.deepEqual(run().kept, ['hourly', 'daily']);
}));

test('a message goes out when no backup arrived for three hours', () => stack((dir, env) => {
  const good = join(dir, 'backups/.last-good');
  const daily = join(dir, 'backups/.last-daily');
  const said = join(dir, 'said');
  const line = readFileSync(kit('backup.cron'), 'utf8').split('\n').find(text => text.includes('.last-good'));
  const command = line.replace(/^(\S+\s+){5}root /, '')
    .replaceAll('/opt/tooltrack-v03-production', dir).replaceAll('/opt/tooltrack-watch/watch.sh', `echo >>${said}`);
  const alarm = () => { rmSync(said, { force: true }); spawnSync('bash', ['-c', command], { env }); return existsSync(said); };
  assert.ok(alarm(), 'no backup ever');
  mkdirSync(join(dir, 'backups'));
  writeFileSync(good, '');
  assert.ok(alarm(), 'no daily copy');
  writeFileSync(daily, '');
  assert.ok(!alarm(), 'just now');
  for (const [hours, expected] of [[2, false], [4, true]]) {
    const then = Date.now() / 1000 - hours * 3600;
    utimesSync(good, then, then);
    assert.equal(alarm(), expected, `${hours} hours`);
  }
  writeFileSync(good, '');
  utimesSync(good, new Date(), new Date());
  for (const [hours, expected] of [[25, false], [27, true]]) {
    const then = Date.now() / 1000 - hours * 3600;
    utimesSync(daily, then, then);
    assert.equal(alarm(), expected, `daily copy ${hours} hours old`);
  }
}));

test('with one backup a day, the message goes out after 26 hours', () => stack((dir, env) => {
  const good = join(dir, 'backups/.last-good');
  const said = join(dir, 'said');
  const line = readFileSync(kit('backup-daily.cron'), 'utf8').split('\n').find(text => text.includes('.last-good'));
  const command = line.replace(/^(\S+\s+){5}root /, '')
    .replaceAll('/opt/tooltrack-v03-production', dir).replaceAll('/opt/tooltrack-watch/watch.sh', `echo >>${said}`);
  mkdirSync(join(dir, 'backups'));
  writeFileSync(good, '');
  for (const [hours, expected] of [[25, false], [27, true]]) {
    const then = Date.now() / 1000 - hours * 3600;
    utimesSync(good, then, then);
    spawnSync('bash', ['-c', command], { env });
    assert.equal(existsSync(said), expected, `${hours} hours`);
  }
}));

test('a backup run removes the unencrypted dump of one that was cut off, and no encrypted copy', () => stack((dir, env) => {
  mkdirSync(join(dir, 'backups'));
  const left = join(dir, 'backups/tooltrack-20260101T000000Z.dump');
  writeFileSync(left, row);
  writeFileSync(`${left}.enc`, 'x');
  // This run fails too: the old dump goes even then.
  spawnSync('bash', [kit('backup.sh'), '--quick'], { env, encoding: 'utf8' });
  assert.equal(existsSync(left), false);
  assert.equal(existsSync(`${left}.enc`), true);
}));

test('a backup log that has grown too big keeps its end and its mode', () => stack((dir, env) => {
  const log = join(dir, 'backup.log');
  writeFileSync(log, `first\n${'x'.repeat(5_000_000)}\nlast\n`, { mode: 0o600 });
  spawnSync('bash', ['-c', `bash ${kit('backup.sh')} --quick >>backup.log 2>&1`], { cwd: dir, env });
  const text = readFileSync(log, 'utf8');
  assert.ok(text.length < 1_100_000);
  // What this run says comes after the kept end.
  assert.match(text, /x\nlast\nThe new backup can't be read/);
  assert.equal(statSync(log).mode & 0o777, 0o600);
  assert.equal(existsSync(`${log}.next`), false);
}));
