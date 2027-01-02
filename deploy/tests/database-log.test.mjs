import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import yaml from 'js-yaml';

// By default PostgreSQL writes a refused value, such as an email address, into
// its log. The image's own start script must still run, so the program is named.
for (const server of ['staging', 'production']) {
  test(`the ${server} database keeps refused values out of its log`, () => {
    const compose = yaml.load(readFileSync(`deploy/${server}-server/compose.yaml`, 'utf8'));
    assert.deepEqual(compose.services.postgres.command, ['postgres', '-c', 'log_error_verbosity=terse']);
    assert.equal(compose.services.postgres.entrypoint, undefined);
  });
}
