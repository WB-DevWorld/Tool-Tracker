import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import yaml from 'js-yaml';

const { updates } = yaml.load(readFileSync('.github/dependabot.yml', 'utf8'));

test('one proposal covers the base image of every app', () => {
  const apps = readdirSync('apps').filter(app => existsSync(`apps/${app}/Dockerfile`)).map(app => `/apps/${app}`);
  const docker = updates.filter(entry => entry['package-ecosystem'] === 'docker');
  assert.equal(docker.length, 1);
  assert.deepEqual([...docker[0].directories].sort(), apps.sort());
  assert.deepEqual(Object.values(docker[0].groups), [{ patterns: ['*'] }]);
});

test('every proposal goes to staging', () => {
  for (const entry of updates) assert.equal(entry['target-branch'], 'staging');
});
