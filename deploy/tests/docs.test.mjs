import assert from 'node:assert/strict';
import test from 'node:test';

import {
  anchors,
  check,
  checkLinks,
  checkPrivate,
  compareRequirements,
  compareRoutes,
  missingNames,
  routes,
} from '../scripts/docs-check.mjs';

test('the documents match the code, link to real places and hold nothing private', () => {
  assert.deepEqual(check(), []);
});

test('headings become the anchors GitHub makes', () => {
  assert.deepEqual(
    [...anchors('# One & two\n## L-004 Re-read the `rule`\n## Same\n## Same\n```\n# not a heading\n```')],
    ['one--two', 'l-004-re-read-the-rule', 'same', 'same-1'],
  );
});

test('broken links, missing headings and pages nobody can find are reported', () => {
  const documents = new Map([
    ['INDEX.md', '[a](docs/a.md) [gone](docs/gone.md) `[code](nowhere.md)` [web](https://example.com)'],
    ['docs/a.md', '# A\n[top](#a) [bad](#b) [out](../../x.md) [code](../src/run.ts)'],
    ['docs/lost.md', '# Lost'],
  ]);
  assert.deepEqual(checkLinks(documents, (path) => path === 'src/run.ts', 'INDEX.md'), [
    'INDEX.md: docs/gone.md does not exist',
    'docs/a.md: #b has no such heading',
    'docs/a.md: ../../x.md leaves the repository',
    'docs/lost.md: not reachable from INDEX.md',
  ]);
});

test('private details are reported without repeating them', () => {
  const key = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
  const token = 'ghp_' + 'a1'.repeat(18);
  for (const [text, what] of [
    [key, 'a private key'],
    [token, 'an access token'],
    ['write to person' + '@company.com', 'an email address'],
    ['server 8.8' + '.4.4', 'a public server address'],
    ['app.8-8' + '-4-4.sslip.io', 'a public server address'],
    ['C:' + '\\Work\\notes', "a path on someone's computer"],
  ]) {
    assert.deepEqual(checkPrivate('page.md', text), [`page.md: holds ${what}`]);
  }
  assert.deepEqual(
    checkPrivate('page.md', 'you@example.com 127.0.0.1 10.0.0.4 192.168.1.2 version 1.2.3 on 2026-12-24, https://localhost'),
    [],
  );
});

test('routes, tables and settings missing from their pages are reported', () => {
  const found = routes(
    "@Controller('api/v2/things')\nclass A { @Get() a() {} @Put(':id/name') b() {} }\n@Controller()\nclass B { @Get() c() {} }",
  );
  assert.deepEqual(found, ['GET /api/v2/things', 'PUT /api/v2/things/{id}/name', 'GET /']);
  assert.deepEqual(compareRoutes(found, '| GET | `/api/v2/things` | List |\n| GET | `/` | Hi |\n| DELETE | `/old` | Gone |'), [
    'docs/architecture/API.md: PUT /api/v2/things/{id}/name is missing',
    'docs/architecture/API.md: DELETE /old no longer exists',
  ]);
  assert.deepEqual(missingNames(['ToolTag', 'Tool'], '| ToolTag |', 'page.md', 'table'), ['page.md: table Tool is missing']);
});

test('a requirement nobody compared with the code is reported, and so is a stray row', () => {
  assert.deepEqual(
    compareRequirements('| BR-01 | a |\n| BR-02 | b |', '| BR-01 | x |\n| BR-01 | y |\n| BR-03 | z |'),
    [
      'docs/project/TRACEABILITY.md: BR-01 is there twice',
      'docs/project/TRACEABILITY.md: BR-02 is missing',
      'docs/project/TRACEABILITY.md: BR-03 is not a requirement',
    ],
  );
});
