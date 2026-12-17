import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import yaml from 'js-yaml';
const read = file => readFileSync(file, 'utf8');
const workflow = name => yaml.load(read('.github/workflows/' + name + '.yml'), { schema: yaml.JSON_SCHEMA });
const ci = workflow('ci');
test('only a WB staging push may publish after both validation suites', () => {
  assert.deepEqual(ci.jobs.publish.needs, ['required','security']);
  assert.ok(ci.jobs.required.needs.includes('images'));
  assert.equal(ci.jobs.images.with.publish, false);
  const images = workflow('build-images').jobs.images.steps;
  const publisher = images.find(s => s.id === 'publish');
  assert.ok(publisher.run.includes('ghcr.io/wb-devworld/'));
  for (const gate of [ci.jobs.publish.if, ci.jobs.staging.if, publisher.if]) {
    for (const condition of ["github.repository == 'WB-DevWorld/Tool-Tracker'", "github.event_name == 'push'",
      "github.ref == 'refs/heads/staging'", "vars.WB_PUBLISH_ENABLED == 'true'"])
      assert.ok(gate.includes(condition), condition);
    assert.ok(!gate.includes('||'));
  }
  assert.ok(ci.jobs.staging.if.includes('STAGING_DEPLOY_ENABLED'));
  for (const name of readdirSync('deploy/scripts').filter(n => n.endsWith('.mjs')))
    assert.doesNotMatch(read('deploy/scripts/' + name), /ben-001-sys/i);
});
test('production remains manual and protected, with no unbacked workflow input', () => {
  const w = workflow('deploy-production');
  assert.deepEqual(Object.keys(w.on), ['workflow_dispatch']);
  assert.equal(w.jobs.deploy.environment, 'production');
  assert.match(w.jobs.deploy.if, /PRODUCTION_DEPLOY_ENABLED/);
  assert.match(w.jobs.deploy.if, /inputs.approve-production/);
  assert.equal(w.on.workflow_dispatch.inputs['allow-unbacked-upgrade'], undefined);
});
test('local deployment only publishes web on loopback and retains its database', () => {
  const overlay = yaml.load(read('deploy/checkpoint.compose.yaml'));
  assert.deepEqual(Object.keys(overlay.services), ['web']);
  assert.match(overlay.services.web.ports[0], /^127\.0\.0\.1:/);
  assert.doesNotMatch(read('deploy/scripts/checkpoint.mjs'), /--volumes|volume rm/);
  assert.deepEqual(ci.jobs.checkpoint.needs, ['required','security']);
  assert.equal(ci.permissions.contents, 'read');
});
test('Node major and service image digest stay aligned', () => {
  const major = read('.node-version').split('.')[0];
  const bases = ['api','web','tracker'].flatMap(app => read('apps/' + app + '/Dockerfile')
    .split('\n').filter(s => s.startsWith('FROM ')).map(s => s.split(' ')[1]));
  assert.equal(bases.length, 6);
  assert.equal(new Set(bases).size, 1);
  assert.ok(bases[0].startsWith('node:' + major + '-alpine@sha256:'));
});
