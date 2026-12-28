import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The owner's eight safety points for storage clean-up (24 December 2026),
// each with a test named after it. The report removes nothing, so these check
// its decisions; the last test carries them out on a throwaway Docker.
const folder = fileURLToPath(new URL('../storage-report/', import.meta.url));
const script = join(folder, 'storage_report.py');
const HOUR = 3600 * 1000;
const root = mkdtempSync(join(tmpdir(), 'storage-report-'));
after(() => rmSync(root, { recursive: true, force: true }));

// A stand-in for the docker command: answers from docker.json, notes each call.
const fakeDocker = `#!/usr/bin/env python3
import json, os, sys, time
here = os.environ["FAKE"]; args = sys.argv[1:]
with open(here + "/calls", "a") as f: f.write(json.dumps(args) + "\\n")
data = json.load(open(here + "/docker.json"))
seen = sum(json.loads(l)[0] == "ps" for l in open(here + "/calls"))
rows = data["containers"] + (data.get("later", []) if seen > 1 else [])
if data.get("fail") == args[0]: sys.exit(1)
if args[0] == "ps": print("\\n".join(r["id"] for r in rows))
elif args[0] == "info": print("active" if data.get("services") else "inactive")
elif args[:2] == ["service", "ls"]: print("one")
elif args[:2] == ["service", "inspect"]: print("\\n".join(json.dumps(r) for r in data["services"]))
elif args[:2] == ["container", "inspect"]: print("\\n".join(json.dumps(r) for r in rows if r["id"] in args))
elif args[:2] == ["image", "ls"]: print("\\n".join(r["id"] for r in data["images"]))
elif args[:2] == ["image", "inspect"]: print("\\n".join(json.dumps(r) for r in data["images"] if r["id"] in args))
elif args[:2] == ["volume", "ls"]: print("\\n".join(r["Name"] for r in data.get("volumes", [])))
elif args[:2] == ["volume", "inspect"]: print("\\n".join(json.dumps({"name": r["Name"], "created": r.get("Created")}) for r in data["volumes"] if r["Name"] in args))
elif args[:2] == ["system", "df"]:
    time.sleep(data.get("slow", 0))
    print(json.dumps({"Images": [{"ID": r["id"], "UniqueSize": "100MB"} for r in data["images"]],
        "Volumes": data.get("volumes", []), "BuildCache": data.get("cache", [])}))
else: sys.exit("not a read-only command: " + " ".join(args))
`;

const stamp = hours => new Date(Date.now() - hours * HOUR).toISOString();
// Every image has a copy in a registry, unless a test says otherwise.
const away = tag => (tag.includes('/') ? tag : `ghcr.io/team/${tag}`).replace(/:[^:/]*$/, '');
const image = (id, tag, hours, extra = {}) =>
  ({ id, tags: tag ? [tag] : null, digests: tag ? [`${away(tag)}@${id}`] : null, created: stamp(hours), tagged: stamp(hours), bytes: 5e8, labels: null, ...extra });
const container = (id, imageId, extra = {}) =>
  ({ id, name: `/${id}`, image: imageId, state: 'running', created: stamp(500), project: 'shop', log: '', log_limit: '', volumes: [null], ...extra });

let count = 0;
function setup(docker = {}, project = {}, policy = {}) {
  const here = join(root, String(count += 1));
  for (const path of ['bin', 'proc', 'state']) mkdirSync(join(here, path), { recursive: true });
  writeFileSync(join(here, 'bin/docker'), fakeDocker);
  chmodSync(join(here, 'bin/docker'), 0o755);
  writeFileSync(join(here, 'proc/locks'), '');
  writeFileSync(join(here, 'deploy.lock'), '');
  writeFileSync(join(here, '.env'), 'UNRELATED=do-not-show\nIMAGE_TAG=v6\n');
  writeFileSync(join(here, 'healthy'), [1, 2, 3, 4, 5, 6].map(n => `2026-01-0${n}T00:00:00Z v${n}\n`).join(''));
  const images = docker.images ?? [6, 5, 4, 3, 2, 1].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100));
  const data = { containers: [container('web', 'sha256:shop6')], ...docker, images };
  writeFileSync(join(here, 'docker.json'), JSON.stringify(data));
  // The last report saw every image unused long ago, unless a test says otherwise.
  const seen = images.map(({ id }) => ({ id, unused_since: (Date.now() - 900 * HOUR) / 1000 }));
  writeFileSync(join(here, 'state/latest.json'), JSON.stringify({ images: seen, disk: { used: 0 } }));
  writeFileSync(join(here, 'policy.json'), JSON.stringify({
    environment: 'staging',
    projects: {
      shop: { images: ['shop', 'ghcr.io/team/shop'], healthy: join(here, 'healthy'), compose: ['shop'], keep: 3, locks: [join(here, 'deploy.lock')],
        references: [{ file: join(here, '.env'), keys: ['IMAGE_TAG'] }], ...project },
      other: { images: ['other', 'ghcr.io/team/other', 'registry.example.com:5000/team/*'], healthy: join(here, 'healthy'), compose: ['other'] },
    },
    ...policy,
  }));
  const args = [script, '--policy', join(here, 'policy.json'), '--state', join(here, 'state'), '--proc', join(here, 'proc')];
  const env = { ...process.env, FAKE: here, PATH: join(here, 'bin') + delimiter + process.env.PATH };
  return {
    here, args, env,
    run: () => spawnSync('python3', args, { env, encoding: 'utf8' }),
    latest: () => JSON.parse(readFileSync(join(here, 'state/latest.json'), 'utf8')),
    calls: () => readFileSync(join(here, 'calls'), 'utf8').trim().split('\n').map(line => JSON.parse(line)),
  };
}
function report(...args) {
  const run = setup(...args);
  const done = run.run();
  assert.equal(done.status, 0, done.stderr);
  const latest = run.latest();
  return { ...run, latest, output: done.stdout, decisions: Object.fromEntries(latest.images.map(row => [row.id.slice(7), row])) };
}
const proposed = decisions => Object.keys(decisions).filter(id => decisions[id].decision === 'candidate').sort();

test('an ordinary day: only old, unused versions beyond the newest three are proposed', () => {
  const { decisions, latest, output } = report();
  assert.deepEqual(proposed(decisions), ['shop1', 'shop2', 'shop3']);
  assert.equal(latest.totals.candidate.at_least_bytes, 3e8);
  assert.match(output, /report only, nothing removed/);
});

test('the newest versions are the last to arrive, to the fraction of a second, and ties are kept', () => {
  const at = (n, time) => image(`sha256:shop${n}`, `shop:v${n}`, 900, { created: `2026-01-01T00:00:0${time}Z`, tagged: `2026-01-01T00:00:0${time}Z` });
  const run = images => proposed(report({ images, containers: [] }, { references: [] }).decisions);
  assert.deepEqual(run([at(1, '1.100'), at(3, '1.300'), at(2, '1.200'), at(4, '1.400')]), ['shop1']);
  assert.deepEqual(run([at(1, '1.1'), at(2, '1.1'), at(3, '2'), at(4, '3')]), []);
  // Created long ago, but pulled after the others.
  assert.deepEqual(run([{ ...at(1, '1'), tagged: '2026-01-02T00:00:00Z' }, at(2, '2'), at(3, '3'), at(4, '4'), at(5, '5')]), ['shop2']);
});

// A case from the ERPNext team: Docker's tag time changes with every new tag.
test('a second tag on an old version never takes the place of a version to go back to', () => {
  const six = tagged => [6, 5, 4, 3, 2, 1].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100, n === 1 ? { tagged: stamp(tagged) } : {}));
  // The record is not what protects release 4 here: it names other releases as well.
  const lines = ['v6', 'v4', 'v1', 'v2', 'v3'];
  for (const tagged of [401, 100]) {
    const run = setup({ images: six(tagged) });
    writeFileSync(join(run.here, 'healthy'), lines.join('\n'));
    assert.equal(run.run().status, 0);
    const kept = Object.fromEntries(run.latest().images.map(row => [row.id.slice(7), row.decision]));
    assert.equal(kept.shop4, 'protected');
  }
  // Seen before the second tag: the first arrival counts.
  const again = setup({ images: six(100) });
  const state = join(again.here, 'state/latest.json');
  const before = JSON.parse(readFileSync(state, 'utf8'));
  for (const row of before.images) row.arrived = (Date.now() - (1000 - Number(row.id.slice(-1)) * 100) * HOUR) / 1000;
  writeFileSync(state, JSON.stringify(before));
  assert.equal(again.run().status, 0);
  assert.deepEqual(again.latest().images.filter(row => row.decision === 'candidate').map(row => row.id.slice(7)).sort(), ['shop1', 'shop2', 'shop3']);
});

test('the last healthy releases stay, and without a record of them everything stays', () => {
  const with_ = (lines, docker) => {
    const run = setup(docker, { references: [] });
    writeFileSync(join(run.here, 'healthy'), lines.join('\n'));
    assert.equal(run.run().status, 0);
    return Object.fromEntries(run.latest().images.map(row => [row.id.slice(7), row]));
  };
  // 5, 4 and 3 never became healthy: 6, 2 and 1 are the last good ones.
  const seven = [6, 5, 4, 3, 2, 1, 0].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100));
  assert.deepEqual(proposed(with_(['x v0', 'x v1', 'x v2', 'x v6'], { images: seven })), ['shop0', 'shop3']);
  // 6 runs and never became healthy either: the record doesn't know it, so everything stays.
  assert.deepEqual(proposed(with_(['x v0', 'x v1', 'x v2'], { images: seven })), []);
  // Going back to a release counts it once, as the newest.
  assert.deepEqual(proposed(with_(['v1', 'v2', 'v6', 'v3', 'v4', 'v3'], {})), ['shop1', 'shop2']);
  // Two are not enough to know the way back, however often they are written.
  const few = with_(['v5', 'v6', 'v5', 'v6'], {});
  assert.deepEqual(proposed(few), []);
  assert.equal(few.shop1.reason, 'fewer than 3 healthy versions of it are on record here, or the running one is not');
  assert.deepEqual(proposed(with_([], {})), []);
  for (const healthy of [undefined, '/no/such/file']) assert.deepEqual(proposed(report({}, { healthy }).decisions), []);
});

test('an image with no known copy off the server stays', () => {
  const images = digests => [6, 5, 4, 3, 2, 1].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100, n < 3 ? { digests } : {}));
  assert.deepEqual(proposed(report({ images: images(null) }).decisions), ['shop3']);
  assert.deepEqual(proposed(report({ images: images(['shop@sha256:abc']) }).decisions), ['shop3']);
});

test('nothing is proposed within 30 minutes of a new container', () => {
  const containers = created => [container('web', 'sha256:shop6'), container('new', 'sha256:shop6', { created })];
  assert.equal(proposed(report({ containers: containers(stamp(0.6)) }).decisions).length, 3);
  for (const created of [stamp(0.4), '']) {
    const { decisions } = report({ containers: containers(created) });
    assert.deepEqual(proposed(decisions), []);
    assert.equal(decisions.shop1.decision, 'waiting');
  }
});

test('teams without a new version for 30 days are listed', () => {
  const others = [image('sha256:other1', 'other:v1', 31 * 24)];
  const { latest, output } = report({ images: [image('sha256:shop6', 'shop:v6', 29 * 24), ...others] });
  assert.deepEqual(latest.quiet, ['other']);
  assert.match(output, /No new version for 30 days: other/);
});

// A case from the Matlao team: ours counted the newest versions by date alone.
test('failed newer releases never push out the versions to go back to', () => {
  const images = ['shop', 'other'].flatMap(name => [1, 2, 3, 4, 5, 6].map(n => image(`sha256:${name}${n}`, `${name}:v${n}`, 1000 - n * 100)));
  // Release 4 runs, 5 and 6 failed: 4, 3 and 2 stay for both images, and only 1 may go.
  const { decisions } = report({ images, containers: [container('a', 'sha256:shop4'), container('b', 'sha256:other4')] }, { references: [] });
  assert.deepEqual(proposed(decisions), ['other1', 'shop1']);
  // A stopped container of a failed release is not the release that runs.
  const failed = report({ containers: [container('a', 'sha256:shop4'), container('b', 'sha256:shop6', { state: 'exited' })] }, { references: [] });
  assert.deepEqual(proposed(failed.decisions), ['shop1']);
});

test('a digest is not taken for a copy elsewhere', () => {
  const digest = name => ({ digests: [`${name}@sha256:abc`] });
  const { decisions } = report({ containers: [], images: [image('sha256:local', 'shop:v1', 900, digest('shop')),
    image('sha256:own', 'localhost:5000/shop:v1', 900, digest('localhost:5000/shop')),
    image('sha256:far', 'ghcr.io/team/shop:v1', 900, digest('ghcr.io/team/shop'))] });
  assert.equal(decisions.local.copy, 'none known');
  assert.equal(decisions.own.copy, 'a registry on this server');
  assert.equal(decisions.far.copy, 'claimed by ghcr.io, not checked');
});

test('our own deployment never clears the build cache that every team shares', () => {
  assert.doesNotMatch(readFileSync(new URL('../staging-server/deploy.sh', import.meta.url), 'utf8'), /prune/);
});

test('our own deployment keeps the running release and two healthy ones, and says what it could not remove', () => {
  const deploy = readFileSync(new URL('../staging-server/deploy.sh', import.meta.url), 'utf8');
  const part = (from, to) => deploy.slice(deploy.indexOf(from), deploy.indexOf(to, deploy.indexOf(from)));
  const run = (healthy, tag) => {
    const here = mkdtempSync(join(root, 'deploy-'));
    if (healthy) writeFileSync(join(here, '.healthy'), healthy.map(name => `2026-01-01T00:00:00Z ${name}\n`).join(''));
    const done = spawnSync('bash', ['-c', `set -euo pipefail
STACK="$1"; tag="$2"; previous=p; log() { echo "LOG $*"; }
docker() { if [ "$1" = images ]; then printf '%s\\n' a b c d e p new '<none>'; else echo "$3" >>"$STACK/removed"; [ "$3" != tooltrack-v03-api:a ]; fi; }
${part('record() {', '\n')}
${part('  record "$tag"', 'else\n  log "health check failed')}`, 'bash', here, tag], { encoding: 'utf8' });
    assert.equal(done.status, 0, done.stderr);
    const removed = join(here, 'removed');
    return { out: done.stdout, removed: existsSync(removed) ? readFileSync(removed, 'utf8').trim().split('\n') : [] };
  };
  const { out, removed } = run(['a', 'b', 'c', 'd', 'd'], 'new');
  assert.deepEqual(removed, ['a', 'b', 'e'].flatMap(name => [`tooltrack-v03-api:${name}`]).concat(['a', 'b', 'e'].map(name => `tooltrack-v03-tracker:${name}`)));
  assert.match(out, /LOG could not remove tooltrack-v03-api:a\n/);
  // Until three healthy releases are on record, nothing goes.
  assert.deepEqual(run(null, 'new').removed, []);
  assert.deepEqual(run(['c', 'c'], 'new').removed, []);
});

test('the label that teams agreed on keeps an image, and is never needed to keep one', () => {
  const images = [6, 5, 4, 3, 2, 1].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100, { labels: n === 1 ? { 'cetech.storage.keep': '' } : null }));
  const { decisions } = report({ images });
  assert.equal(decisions.shop1.reason, 'its label says to keep it');
  assert.deepEqual(proposed(decisions), ['shop2', 'shop3']);
});

test('1. running applications remain unaffected: used images are protected and only read-only commands run', () => {
  const { decisions, calls } = report({ containers: [container('web', 'sha256:shop6'), container('old', 'sha256:shop1'),
    container('stopped', 'sha256:shop2', { state: 'exited' })] });
  assert.deepEqual(proposed(decisions), ['shop3']);
  assert.equal(decisions.shop1.reason, 'a container uses it');
  assert.equal(decisions.shop2.reason, 'a container uses it');
  const allowed = ['ps', 'info', 'container inspect', 'image ls', 'image inspect', 'service ls', 'service inspect', 'system df', 'volume ls', 'volume inspect'];
  for (const call of calls()) assert.ok(allowed.includes(call[0]) || allowed.includes(call.slice(0, 2).join(' ')), call.join(' '));
  for (const command of [['image', 'rm', 'x'], ['volume', 'rm', 'x'], ['system', 'prune'], ['builder', 'prune'], ['buildx', 'history', 'ls'], ['stop', 'x'], ['exec', 'x']]) {
    const tried = spawnSync('python3', ['-B', '-c', 'import sys; sys.path.insert(0, sys.argv[1]); import storage_report; storage_report.docker(*sys.argv[2:])',
      folder, ...command], { encoding: 'utf8' });
    assert.match(tried.stderr, /refused/);
  }
  assert.doesNotMatch(readFileSync(script, 'utf8'), /os\.(remove|unlink|rmdir|truncate|kill)|shutil|shell=True|prune/);
});

test('2. active application data is protected: no volume is ever proposed, attached or not', () => {
  const volumes = ['shop_postgres_data', 'forgotten'].map(Name => ({ Name, Size: '2GB', Links: '0', Created: '2026-11-24T10:00:00Z' }));
  const { latest } = report({ volumes, containers: [container('db', 'sha256:shop6', { volumes: ['shop_postgres_data', null] })] });
  assert.deepEqual(latest.volumes.map(({ name, attached, decision }) => [name, attached, decision]),
    [['shop_postgres_data', true, 'protected'], ['forgotten', false, 'protected']]);
  assert.equal(latest.volumes[1].created, '2026-11-24T10:00:00Z');
  assert.equal(latest.volume_bytes, 4e9);
});

test('3. active builds and deployment dependencies are protected', () => {
  assert.ok(!proposed(report({}, { references: [] }).decisions).includes('shop6'));
  // The version a deployment file names, however old it is.
  const pinned = setup();
  writeFileSync(join(pinned.here, '.env'), 'IMAGE_TAG="v1"\n');
  assert.equal(pinned.run().status, 0);
  assert.equal(pinned.latest().images.find(row => row.id === 'sha256:shop1').reason, 'a deployment file names it');
  // What a Docker service would go back to.
  const service = report({ services: [{ now: 'shop:v6', before: 'shop:v2@sha256:abc' }],
    images: [6, 5, 4, 3, 2].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100, n === 2 ? { digests: ['shop@sha256:abc'] } : {})) });
  assert.deepEqual(proposed(service.decisions), ['shop3']);
  // A build seen as a process, or in Docker's own list.
  const process_ = setup();
  mkdirSync(join(process_.here, 'proc/42'));
  writeFileSync(join(process_.here, 'proc/42/cmdline'), 'docker\0compose\0-p\0other\0up\0-d\0--build\0');
  assert.equal(process_.run().status, 0);
  assert.equal(process_.latest().totals.candidate, undefined);
  assert.deepEqual(proposed(report({ cache: [{ Size: '1GB', InUse: 'true' }] }).decisions), []);
  // Something built or pulled just now, however old the image itself is.
  const fresh = report({ containers: [], images: [1, 2, 3, 4].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 900 - n, { tagged: stamp(5 - n) })) }, { references: [] });
  assert.equal(fresh.decisions.shop1.decision, 'waiting');
});

test('4. valuable shared caches are preserved: the build cache is measured, never proposed', () => {
  const { latest } = report({ cache: [{ Size: '6GB', InUse: 'false', Shared: 'true' }, { Size: '4GB', InUse: 'false' }] }, {}, { cache_limit_gb: 8 });
  assert.deepEqual(latest.cache, { bytes: 1e10, in_use: 0, over_limit: 2e9 });
  assert.ok(!('decision' in latest.cache));
});

test('5. user-owned data cannot be proposed: whatever the policy does not know is protected', () => {
  const images = [image('sha256:nextcloud', 'nextcloud:29', 900), image('sha256:untagged', null, 900),
    image('sha256:lookalike', 'shop-customer-files:v1', 900)];
  const { decisions } = report({ images, containers: [] });
  assert.deepEqual(proposed(decisions), []);
  for (const row of Object.values(decisions)) assert.equal(row.reason, 'no known owner');
  // A rule wide enough to claim everything is refused, as is any unknown setting.
  for (const [project, policy] of [[{ images: ['*'] }], [{ images: ['?hop'] }], [{ keep: 2 }], [{ volumes: ['*'] }], [{}, { min_age_hours: 71 }],
    [{}, { delete: true }], [{}, { environment: 'live' }]]) {
    const run = setup({}, project, policy);
    const done = run.run();
    assert.equal(done.status, 1);
    assert.match(done.stderr, /policy:/);
    assert.equal(existsSync(join(run.here, 'calls')), false);
  }
});

test('6. cleanup respects ownership and permissions', () => {
  const others = [4, 3, 2, 1].map(n => image(`sha256:team${n}`, `registry.example.com:5000/team/app:v${n}`, 1000 - n * 100));
  const both = image('sha256:both', 'shop:v0', 990, { tags: ['shop:v0', 'other:v0'] });
  const label = image('sha256:label', 'shop:v00', 995, { labels: { 'com.docker.compose.project': 'other' } });
  const half = image('sha256:half', 'shop:v000', 996, { tags: ['shop:v000', 'unknown:v1'] });
  const run = report({ images: [...[6, 5, 4, 3].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100)), ...others, both, label, half] });
  assert.deepEqual(proposed(run.decisions), ['shop3', 'team1']);
  assert.equal(run.decisions.team1.owner, 'other');
  assert.equal(run.decisions.both.reason, 'more than one possible owner');
  assert.equal(run.decisions.label.reason, 'more than one possible owner');
  assert.equal(run.decisions.half.reason, 'no known owner');
  // Production never gets further than asking.
  const production = report({}, {}, { environment: 'production' });
  assert.deepEqual(proposed(production.decisions), []);
  assert.equal(production.decisions.shop1.decision, 'needs approval');
  // Reports are for the server's administrator only, and hold no secrets.
  assert.equal(statSync(join(run.here, 'state/latest.json')).mode & 0o077, 0);
  assert.doesNotMatch(run.output + JSON.stringify(run.latest) + JSON.stringify(run.calls()), /do-not-show|\.Env|Config\.Cmd/);
  // Without the right to ask Docker there is no report, not a half one.
  const refused = setup({ fail: 'system' });
  const kept = readFileSync(join(refused.here, 'state/latest.json'), 'utf8');
  assert.equal(refused.run().status, 1);
  assert.equal(readFileSync(join(refused.here, 'state/latest.json'), 'utf8'), kept);
});

test('7. concurrent operations cannot create unsafe races', async () => {
  // A lock held by a real deployment, found without taking it.
  const held = setup();
  const lock = join(held.here, 'deploy.lock');
  const args = held.args.with(held.args.indexOf('--proc') + 1, '/proc');
  const holder = spawn('flock', ['-n', lock, 'sh', '-c', 'echo ready; exec sleep 30']);
  await new Promise(done => holder.stdout.once('data', done));
  try {
    assert.equal(spawnSync('python3', args, { env: held.env }).status, 0);
    assert.equal(held.latest().images.find(row => row.id === 'sha256:shop1').reason, 'a deployment or backup is running');
  } finally {
    holder.kill();
  }
  // A wrong path protects the project instead of quietly dropping the check.
  assert.deepEqual(proposed(report({}, { locks: ['/no/such/lock'] }).decisions), []);
  assert.equal(proposed(report({}, { locks: [{ path: '/no/such/lock', may_be_absent: true }] }).decisions).length, 3);
  assert.deepEqual(proposed(report({}, { references: [{ file: '/no/such/file', keys: ['IMAGE_TAG'] }] }).decisions), []);
  // An image that a container starts using while the report runs.
  assert.deepEqual(proposed(report({ later: [container('new', 'sha256:shop2')] }).decisions), ['shop1', 'shop3']);
  // An image that was in use until a moment ago waits like a new one.
  const stopped = setup();
  writeFileSync(join(stopped.here, 'state/latest.json'), JSON.stringify({ images: [], disk: { used: 0 } }));
  assert.equal(stopped.run().status, 0);
  assert.equal(stopped.latest().totals.waiting.count, 3);
  // Two reports at once: the second does not start.
  const slow = setup({ slow: 3 });
  const first = spawn('python3', slow.args, { env: slow.env });
  const ended = new Promise(done => first.once('exit', done));
  while (!existsSync(join(slow.here, 'calls'))) await new Promise(done => setTimeout(done, 20));
  const second = slow.run();
  assert.equal(second.status, 1);
  assert.match(second.stderr, /another report is running/);
  assert.equal(await ended, 0);
});

test('8. cleanup can be monitored, audited and safely interrupted', async () => {
  const run = setup({ slow: 30 });
  const latest = join(run.here, 'state/latest.json');
  const kept = readFileSync(latest, 'utf8');
  const stopped = spawn('python3', run.args, { env: run.env });
  const ended = new Promise(done => stopped.once('exit', done));
  while (!existsSync(join(run.here, 'calls')) || !run.calls().some(call => call[0] === 'system')) await new Promise(done => setTimeout(done, 20));
  stopped.kill('SIGTERM');
  assert.notEqual(await ended, 0);
  assert.equal(readFileSync(latest, 'utf8'), kept);
  assert.equal(existsSync(join(run.here, 'state/history.jsonl')), false);
  // The next run carries on, and leaves one line for each report.
  writeFileSync(join(run.here, 'docker.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(run.here, 'docker.json'))), slow: 0 }));
  assert.equal(run.run().status, 0);
  assert.equal(run.run().status, 0);
  for (const row of run.latest().images) assert.ok(row.reason, row.id);
  const history = readFileSync(join(run.here, 'state/history.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.equal(history.length, 2);
  assert.deepEqual(history[1].proposed.map(row => row.refs[0]).sort(), ['shop:v1', 'shop:v2', 'shop:v3']);
  assert.match(history[1].disk.level, /^(ok|watch|act|urgent|critical)$/);
  assert.equal(history[1].used_since_last, history[1].disk.used - history[0].disk.used);
});

// The teams' shared list has 35 tests. These close the gaps in parts A to C;
// README.md says where each number is covered.
test('shared list 3 and 4: versions are kept for each image name, also for one that is rarely released', () => {
  const names = ['shop', 'ghcr.io/team/shop-mail'];
  const daily = [6, 5, 4, 3, 2, 1].map(n => image(`sha256:shop${n}`, `${names[0]}:v${n}`, 1000 - n * 100));
  const rare = [2, 1].map(n => image(`sha256:rare${n}`, `${names[1]}:v${n}`, 2000 - n * 100));
  const { decisions } = report({ images: [...daily, ...rare] }, { images: [...names, 'ghcr.io/team/shop'] });
  assert.deepEqual(proposed(decisions), ['shop1', 'shop2', 'shop3']);
  assert.equal(decisions.rare1.decision, 'protected');
});

test('shared list 11: an image without a date stays', () => {
  const images = [6, 5, 4, 3, 2, 1].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100, n === 1 ? { created: '', tagged: '0001-01-01T00:00:00Z' } : {}));
  const { decisions } = report({ images });
  assert.equal(decisions.shop1.reason, 'its age is unknown');
  assert.deepEqual(proposed(decisions), ['shop2', 'shop3']);
});

test('shared list 12: where production runs too, its rule holds for every team on the server', () => {
  const images = ['shop', 'other'].flatMap(name => [1, 2, 3, 4, 5, 6].map(n => image(`sha256:${name}${n}`, `${name}:v${n}`, 1000 - n * 100)));
  const { decisions } = report({ images, containers: [container('a', 'sha256:shop6'), container('b', 'sha256:other6')] }, {}, { environment: 'production' });
  assert.deepEqual(proposed(decisions), []);
  for (const id of ['shop1', 'other1']) assert.equal(decisions[id].decision, 'needs approval');
});

test('shared list 14: a record that does not know the running version protects everything of that name', () => {
  const run = setup({}, { references: [] });
  writeFileSync(join(run.here, 'healthy'), 'v1\nv2\nv3\nv4\n');
  assert.equal(run.run().status, 0);
  assert.equal(run.latest().totals.candidate, undefined);
});

test('shared list 16: what cannot be read ends the report as failed, never as "nothing found"', () => {
  for (const fail of ['ps', 'info', 'container', 'image', 'system', 'volume']) {
    const run = setup({ fail, volumes: [{ Name: 'data', Size: '1GB' }] });
    const kept = readFileSync(join(run.here, 'state/latest.json'), 'utf8');
    const done = run.run();
    assert.equal(done.status, 1, fail);
    assert.match(done.stderr, /^no report: docker/, fail);
    assert.equal(readFileSync(join(run.here, 'state/latest.json'), 'utf8'), kept);
    assert.equal(existsSync(join(run.here, 'state/history.jsonl')), false);
  }
  const run = setup();
  const done = spawnSync('python3', [...run.args, '--disk', '/no/such/disk'], { env: run.env, encoding: 'utf8' });
  assert.equal(done.status, 1);
  assert.match(done.stderr, /^no report: the disk cannot be read/);
});

test('shared list 19 and 20: the 72 hours count from the first sight as unused, survive a restart, and start again when lost', () => {
  const after_ = hours => {
    const run = setup();
    const state = join(run.here, 'state/latest.json');
    const before = JSON.parse(readFileSync(state, 'utf8'));
    for (const row of before.images) row.unused_since = (Date.now() - hours * HOUR) / 1000;
    writeFileSync(state, JSON.stringify(before));
    assert.equal(run.run().status, 0);
    return run;
  };
  assert.equal(after_(71).latest().totals.candidate, undefined);
  const old = after_(73);
  assert.equal(old.latest().totals.candidate.count, 3);
  // Each run is a new process: the first sight came from the file.
  assert.equal(old.run().status, 0);
  assert.equal(old.latest().totals.candidate.count, 3);
  rmSync(join(old.here, 'state/latest.json'));
  assert.equal(old.run().status, 0);
  assert.equal(old.latest().totals.waiting.count, 3);
  // A damaged file is reported, not taken for an empty one.
  writeFileSync(join(old.here, 'state/latest.json'), '{"images": [');
  assert.equal(old.run().status, 1);
});

test('shared list 34: an image that is being downloaded stays', () => {
  const run = setup();
  mkdirSync(join(run.here, 'proc/43'));
  writeFileSync(join(run.here, 'proc/43/cmdline'), 'docker\0pull\0shop:v7\0');
  assert.equal(run.run().status, 0);
  assert.equal(run.latest().totals.candidate, undefined);
  // Fetched without a command we could see: it is new to us, so it waits.
  const quiet = setup({ images: [7, 6, 5, 4, 3, 2, 1].map(n => image(`sha256:shop${n}`, `shop:v${n}`, 1000 - n * 100)) });
  const state = join(quiet.here, 'state/latest.json');
  const before = JSON.parse(readFileSync(state, 'utf8'));
  writeFileSync(state, JSON.stringify({ ...before, images: before.images.filter(row => row.id !== 'sha256:shop1') }));
  assert.equal(quiet.run().status, 0);
  assert.equal(quiet.latest().images.find(row => row.id === 'sha256:shop1').decision, 'waiting');
});

test('the example policy and the timer fit the script', () => {
  const run = setup();
  const example = join(folder, 'policy.example.json');
  const loaded = execFileSync('python3', ['-B', '-c', 'import sys; sys.path.insert(0, sys.argv[1]); import storage_report; print(storage_report.load_policy(sys.argv[2])["environment"])',
    folder, example], { encoding: 'utf8', env: run.env });
  assert.equal(loaded.trim(), 'staging');
  assert.match(readFileSync(join(folder, 'storage-report.service'), 'utf8'), /ExecStart=\/usr\/bin\/python3 \/opt\/storage-report\/storage_report\.py\n/);
});

// Creates and removes its own images, so it runs only where Docker is thrown away.
test('on a real Docker, carrying out the proposal leaves the application, its data and its cache whole',
  { skip: process.env.STORAGE_DOCKER_TESTS !== '1' && 'set STORAGE_DOCKER_TESTS=1 on a throwaway Docker' }, () => {
    const name = `storage-report-test-${process.pid}`;
    const here = join(root, 'real');
    mkdirSync(join(here, 'state'), { recursive: true });
    const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
    const build = version => spawnSync('docker', ['build', '--progress=plain', '-t', `${name}:v${version}`, '--build-arg', `VERSION=${version}`, '-'], {
      encoding: 'utf8', input: 'FROM alpine:3.22\nRUN echo shared > /shared\nARG VERSION\nRUN echo $VERSION > /version\n' });
    const policy = join(here, 'policy.json');
    writeFileSync(policy, JSON.stringify({ environment: 'development', projects: { mine: { images: [name], healthy: join(here, 'healthy') } } }));
    writeFileSync(join(here, 'healthy'), 'v1\nv2\nv3\nv4\nv5\n');
    // The same script with its clock moved on, since nothing here is 72 hours old,
    // and with a copy elsewhere assumed, since nothing here was ever sent to a registry.
    const run = hours => execFileSync('python3', ['-B', '-c', `import sys, time
sys.path.insert(0, sys.argv.pop(1)); import storage_report
storage_report.copy_of = lambda digests: 'claimed by this test'
real = time.time; storage_report.time.time = lambda: real() + ${hours} * 3600
sys.exit(storage_report.main())`, folder, '--policy', policy, '--state', join(here, 'state')], { encoding: 'utf8' });
    const mine = () => JSON.parse(readFileSync(join(here, 'state/latest.json'), 'utf8')).images.filter(row => row.refs.some(ref => ref.startsWith(name)));
    const state = () => docker('container', 'inspect', name, '--format', '{{.Id}} {{.State.StartedAt}} {{.State.Status}} {{.RestartCount}}');
    const data = () => docker('exec', name, 'sha256sum', '/data/file');
    try {
      for (const version of [1, 2, 3, 4, 5, 6]) assert.equal(build(version).status, 0);
      docker('run', '-d', '--name', name, '-v', `${name}:/data`, `${name}:v5`, 'sh', '-c', 'echo precious > /data/file; exec sleep 600');
      docker('volume', 'create', `${name}-unattached`);
      while (!docker('exec', name, 'ls', '/data')) { /* the file is being written */ }
      const before = [state(), data()];
      // Shared list 24: the report itself changes nothing.
      const everything = () => [docker('image', 'ls', '-a', '--no-trunc', '--format', '{{.ID}} {{.Repository}}:{{.Tag}}'), docker('ps', '-a', '--no-trunc', '--format', '{{.ID}} {{.Image}} {{.State}}'), docker('volume', 'ls')]
        .map(list => list.split('\n').sort());  // Docker lists images of the same second in any order
      const whole = everything();
      run(0);
      assert.deepEqual(everything(), whole);
      assert.ok(mine().every(row => row.decision !== 'candidate'));
      run(80);
      const candidates = mine().filter(row => row.decision === 'candidate');
      assert.deepEqual(candidates.flatMap(row => row.refs.filter(ref => ref.includes(':v'))).sort(), [`${name}:v1`, `${name}:v2`]);
      assert.deepEqual([state(), data()], before);
      // What a later cleaner would do: one image at a time, and never by force.
      for (const row of candidates) docker('image', 'rm', row.refs.find(ref => ref.includes(':v')));
      assert.deepEqual([state(), data()], before);
      assert.ok(docker('volume', 'ls', '-q').includes(`${name}-unattached`));
      // The way back still starts.
      docker('run', '--rm', `${name}:v3`, 'true');
      const again = build(7);
      assert.equal(again.status, 0);
      assert.match(again.stderr, /CACHED/);
    } finally {
      spawnSync('docker', ['rm', '-f', name]);
      spawnSync('docker', ['volume', 'rm', name, `${name}-unattached`]);
      spawnSync('docker', ['image', 'rm', ...[1, 2, 3, 4, 5, 6, 7].map(version => `${name}:v${version}`)]);
    }
  });
