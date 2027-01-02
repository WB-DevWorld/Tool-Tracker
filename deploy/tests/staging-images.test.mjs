import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';

const deploy = new URL('../', import.meta.url).pathname;
const sha = 'a'.repeat(40);
const tag = sha.slice(0, 12);

// Runs the staging deploy.sh against stand-ins for docker, git and curl.
// `pull` is what the registry answers; `revision` is the image's own label.
function release({ images, pull = 'ok', revision = sha, healthy = [], runs = 1, kind = 'staging', buildLog = '' }) {
  const root = mkdtempSync(join(tmpdir(), 'staging-images-'));
  try {
    const stack = join(root, 'stack');
    const bin = join(root, 'bin');
    mkdirSync(stack);
    mkdirSync(bin);
    const program = (name, body) => {
      writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    program('docker', `echo "$*" >>"${root}/docker.log"
case "$*" in
  *' ps -q '*) echo container ;;
  pull*) ${pull === 'ok' ? 'echo pulled' : 'echo "manifest unknown" >&2; exit 1'} ;;
  *image.revision*) echo ${revision} ;;
  inspect*) echo healthy ;;
  'images tooltrack-v03-'*) printf '%s\\n' ${tag} previous middle oldest ;;
  'images ghcr.io/'*) printf '%s\\n' sha-${tag}00 sha-previous00 sha-middle00 sha-oldest00 ;;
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
esac`);
    program('sleep', ':');
    cpSync(join(deploy, `${kind}-server/deploy.sh`), join(stack, 'deploy.sh'));
    writeFileSync(join(stack, 'compose.yaml'), 'old\n');
    writeFileSync(join(stack, '.env'), `HOST=app.example.com\nIMAGE_TAG=previous\n${images ? `IMAGES=${images}\n` : ''}`);
    writeFileSync(join(stack, 'backup.sh'), 'exit 0\n');
    if (buildLog) writeFileSync(join(stack, 'build.log'), buildLog);
    if (healthy.length) writeFileSync(join(stack, '.healthy'), healthy.map(name => `2026-12-01T00:00:00Z ${name}\n`).join(''));
    const { HOST: _, IMAGES: __, REGISTRY: ___, ...env } = process.env;
    let result;
    for (let run = 0; run < runs; run++) {
      result = spawnSync('bash', ['./deploy.sh', sha, '--yes-production'], {
        cwd: stack, encoding: 'utf8', env: { ...env, PATH: `${bin}:${process.env.PATH}`, STACK: stack },
      });
    }
    return {
      status: result.status,
      output: result.stdout + result.stderr,
      log: existsSync(join(stack, 'deploy.log')) ? readFileSync(join(stack, 'deploy.log'), 'utf8') : '',
      buildLog: existsSync(join(stack, 'build.log')) ? readFileSync(join(stack, 'build.log'), 'utf8') : '',
      env: readFileSync(join(stack, '.env'), 'utf8'),
      failed: existsSync(join(stack, '.failed')),
      calls: readFileSync(join(root, 'docker.log'), 'utf8').trim().split('\n'),
    };
  } finally {
    rmSync(root, { recursive: true });
  }
}
const builds = run => run.calls.filter(call => call.startsWith('build'));

test('with IMAGES=registry the server downloads the images and builds nothing', () => {
  const run = release({ images: 'registry' });
  assert.equal(run.status, 0, run.output);
  assert.deepEqual(builds(run), []);
  for (const kind of ['api', 'tracker']) {
    assert.ok(run.calls.includes(`pull -q ghcr.io/wb-devworld/tooltrack-${kind}:sha-${sha}`));
    assert.ok(run.calls.includes(`tag ghcr.io/wb-devworld/tooltrack-${kind}:sha-${sha} tooltrack-v03-${kind}:${tag}`));
  }
  assert.match(run.env, new RegExp(`^IMAGE_TAG=${tag}$`, 'm'));
});

test('without the setting the server builds as before', () => {
  const run = release({});
  assert.equal(run.status, 0, run.output);
  assert.equal(builds(run).length, 2);
  assert.ok(!run.calls.some(call => call.startsWith('pull')));
});

test('images that are not published yet are waited for, never built, and logged once', () => {
  const run = release({ images: 'registry', pull: 'missing', runs: 3 });
  assert.equal(run.status, 0, run.output);
  assert.deepEqual(builds(run), []);
  assert.equal(run.failed, false, 'the next run must try again');
  assert.match(run.env, /^IMAGE_TAG=previous$/m);
  assert.equal(run.log.split('waiting for the published images').length - 1, 1);
  assert.match(run.buildLog, /manifest unknown/);
});

test('an image built from another commit is refused', () => {
  const run = release({ images: 'registry', revision: 'b'.repeat(40) });
  assert.match(run.buildLog, /was built from b{40}/);
  assert.match(run.env, /^IMAGE_TAG=previous$/m);
  assert.ok(!run.calls.some(call => call.includes(' up -d')));
});

test('an old release goes under both names, and the kept ones stay', () => {
  const run = release({ images: 'registry', healthy: ['oldest', 'middle', 'previous'] });
  assert.equal(run.status, 0, run.output);
  assert.deepEqual(run.calls.filter(call => call.startsWith('image rm')), [
    'image rm tooltrack-v03-api:oldest', 'image rm ghcr.io/wb-devworld/tooltrack-api:sha-oldest00',
    'image rm tooltrack-v03-tracker:oldest', 'image rm ghcr.io/wb-devworld/tooltrack-tracker:sha-oldest00',
  ]);
});

test('production keeps the release and the two healthy ones before it, and touches no other name', () => {
  const run = release({ kind: 'production', healthy: ['oldest', 'middle', 'previous'] });
  assert.equal(run.status, 0, run.output);
  assert.deepEqual(run.calls.filter(call => call.startsWith('image rm')), [
    'image rm tooltrack-v03-api:oldest', 'image rm tooltrack-v03-tracker:oldest',
  ]);
});

test('production removes nothing until three healthy releases are on record', () => {
  const run = release({ kind: 'production', healthy: ['previous'] });
  assert.equal(run.status, 0, run.output);
  assert.ok(!run.calls.some(call => call.startsWith('image rm')));
});

for (const kind of ['staging', 'production']) {
  test(`${kind}: a log that has grown too big keeps its end, a small one stays whole`, () => {
    const big = release({ kind, buildLog: `first\n${'x'.repeat(5_000_000)}\nlast\n` });
    assert.equal(big.status, 0, big.output);
    assert.ok(big.buildLog.length < 1_100_000);
    assert.match(big.buildLog, /x\nlast\n/);
    assert.match(release({ kind, buildLog: 'first\nlast\n' }).buildLog, /^first\nlast\n/);
  });
}

test('GitHub publishes the tracker with real accounts, and pull requests write no shared cache', () => {
  const { steps } = yaml.load(readFileSync(new URL('../../.github/workflows/build-images.yml', import.meta.url), 'utf8')).jobs.images;
  assert.match(steps.find(step => step.id === 'publish').run, /for app in web api tracker;/);
  const built = steps.filter(step => step.uses?.startsWith('docker/build-push-action'));
  assert.equal(built.length, 3);
  assert.equal(built.find(step => step.with.file === 'apps/tracker/Dockerfile').with['build-args'], 'NEXT_PUBLIC_TRACKER_STORE=server');
  for (const step of built) assert.match(step.with['cache-to'], /^\$\{\{ github\.event_name == 'push' && /);
});

test('every container on a server has a log limit', () => {
  for (const kind of ['staging', 'production']) {
    const { services } = yaml.load(readFileSync(join(deploy, `${kind}-server/compose.yaml`), 'utf8'));
    for (const [name, service] of Object.entries(services)) {
      assert.ok(service.logging?.options?.['max-size'], `${kind} ${name} has no log limit`);
      assert.ok(service.logging.options['max-file'], `${kind} ${name} has no limit on log files`);
    }
  }
});
