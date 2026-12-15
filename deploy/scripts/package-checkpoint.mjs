import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const source = git('rev-parse', 'HEAD');
if (process.env.GITHUB_SHA) assert.equal(source, process.env.GITHUB_SHA);
const tree = git('rev-parse', 'HEAD^{tree}');
const files = git('ls-tree', '-r', '--name-only', 'HEAD').split('\n');
for (const name of ['deploy/scripts/checkpoint.mjs', 'deploy/checkpoint.compose.yaml',
  'docs/handoff/README.md', 'pnpm-lock.yaml', 'apps/web/Dockerfile', 'apps/api/Dockerfile'])
  assert.ok(files.includes(name), 'Missing checkpoint input ' + name);
assert.ok(!files.some(name => /(^|\/)\.env($|\.)/.test(name) && !name.endsWith('.example')),
  'Do not package private environment files');
mkdirSync('tmp/checkpoint', { recursive: true });
const archive = 'ToolTrack-' + source + '.tar.gz';
git('archive', '--format=tar.gz', '--prefix=ToolTrack/', '--output=tmp/checkpoint/' + archive, source);
const sha256 = createHash('sha256').update(readFileSync('tmp/checkpoint/' + archive)).digest('hex');
const metadata = { source, tree, sha256, archive, run: process.env.GITHUB_RUN_ID,
  attempt: process.env.GITHUB_RUN_ATTEMPT, ref: process.env.GITHUB_REF,
  migrations: files.filter(n => n.endsWith('/migration.sql')),
  start: 'node deploy/scripts/checkpoint.mjs up', resume: 'node deploy/scripts/checkpoint.mjs resume' };
writeFileSync('tmp/checkpoint/SHA256SUMS', sha256 + '  ' + archive + '\n');
writeFileSync('tmp/checkpoint/checkpoint.json', JSON.stringify(metadata, null, 2) + '\n');
console.log('Source checkpoint', metadata);
