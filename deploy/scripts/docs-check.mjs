// Keeps the documents in step with the code. The rules are explained in
// DOCUMENTATION_MAINTENANCE.md. It can't tell whether a sentence is true.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const INDEX = 'PROJECT_KNOWLEDGE_INDEX.md';
const DATABASE = 'docs/architecture/DATABASE.md';
const API = 'docs/architecture/API.md';
const SETTINGS = 'docs/engineering/DEVELOPMENT.md';
const REQUIREMENTS = 'docs/project/REQUIREMENTS.md';
const MATRIX = 'docs/project/TRACEABILITY.md';
// Read by GitHub or by coding tools, not by people browsing the documents.
const NOT_INDEXED = ['.github/pull_request_template.md'];
// The staging address was published here before the rule existed, and its
// compose file needs it.
const ADDRESS_ALLOWED = [
  'deploy/staging-server/README.md',
  'docs/identity/ACCESSLOBBY-SIGN-IN-PLAN.md',
];

const withoutCode = (text) =>
  text.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');

// The heading anchors that GitHub makes.
export function anchors(text) {
  const seen = new Map();
  const found = new Set();
  for (const [, title] of text.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const slug = title
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const used = seen.get(slug) ?? 0;
    seen.set(slug, used + 1);
    found.add(used ? `${slug}-${used}` : slug);
  }
  for (const [, id] of text.matchAll(/<a\s+(?:id|name)="([^"]+)"/g)) found.add(id);
  return found;
}

export function links(text) {
  const body = withoutCode(text);
  return [
    ...[...body.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => m[1]),
    ...[...body.matchAll(/^\[[^\]]+\]:\s*(\S+)/gm)].map((m) => m[1]),
  ].filter((link) => !/^[a-z][a-z\d+.-]*:/i.test(link) && !link.startsWith('//'));
}

// documents: Map of path to text. exists: whether any other path is there.
export function checkLinks(documents, exists, index = INDEX) {
  const problems = [];
  const reached = new Set([index]);
  const queue = [index];
  const targets = new Map();
  for (const [file, text] of documents) {
    const mine = [];
    for (const link of links(text)) {
      const [path, anchor] = decodeURIComponent(link).split('#');
      const target = path ? normalize(join(dirname(file), path)).replaceAll('\\', '/').replace(/\/$/, '') : file;
      if (target.startsWith('..')) problems.push(`${file}: ${link} leaves the repository`);
      else if (!documents.has(target) && !exists(target)) problems.push(`${file}: ${link} does not exist`);
      else if (anchor && documents.has(target) && !anchors(documents.get(target)).has(anchor))
        problems.push(`${file}: ${link} has no such heading`);
      mine.push(target);
    }
    targets.set(file, mine);
  }
  while (queue.length)
    for (const target of targets.get(queue.pop()) ?? [])
      if (documents.has(target) && !reached.has(target)) {
        reached.add(target);
        queue.push(target);
      }
  for (const file of documents.keys())
    if (!reached.has(file) && !NOT_INDEXED.includes(file)) problems.push(`${file}: not reachable from ${index}`);
  return problems;
}

const isPublic = (ip) => {
  const [a, b, c, d] = ip.map(Number);
  if ([a, b, c, d].some((part) => part > 255)) return false;
  return !(
    [0, 10, 127].includes(a) ||
    a >= 224 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && c === 2))) ||
    (a === 169 && b === 254) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
};
const PRIVATE = [
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    'an access token',
    /\b(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|sk-[A-Za-z0-9_-]{24,}|xox[abprs]-[\w-]{10,}|AIza[\w-]{35})/,
  ],
  ["a path on someone's computer", /\b[A-Z]:\\+[A-Za-z]|(?:^|[\s"'`(])\/(?:Users|home)\/(?!user\b)\w/m],
];

// Never repeats what it found, because CI logs are public too.
export function checkPrivate(file, text) {
  const problems = PRIVATE.filter(([, pattern]) => pattern.test(text)).map(([what]) => `${file}: holds ${what}`);
  const emails = [...text.matchAll(/[\w.+-]+@([\w-]+(?:\.[\w-]+)*\.[a-z]{2,})\b/gi)].map((m) => m[1].toLowerCase());
  if (emails.some((domain) => !/(^|\.)example(\.(com|org|net|test))?$|\.(test|invalid)$|^users\.noreply\.github\.com$/.test(domain)))
    problems.push(`${file}: holds an email address`);
  const addresses = [...text.matchAll(/(?<![\w.-])(?:[\w-]+\.)?(\d{1,3})[.-](\d{1,3})[.-](\d{1,3})[.-](\d{1,3})(?![\d-])/g)];
  if (!ADDRESS_ALLOWED.includes(file) && addresses.some((m) => isPublic(m.slice(1))))
    problems.push(`${file}: holds a public server address`);
  return problems;
}

export function routes(source) {
  const found = [];
  const parts = source.split(/@Controller\((?:'([^']*)')?\)/);
  for (let i = 1; i < parts.length; i += 2)
    for (const [, method, path] of parts[i + 1].matchAll(/@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?\s*\)/g))
      found.push(`${method.toUpperCase()} /${[parts[i], path].filter(Boolean).join('/')}`.replace(/:(\w+)/g, '{$1}'));
  return found;
}

const documented = (text) =>
  [...text.matchAll(/^\| (GET|POST|PUT|PATCH|DELETE) \| `([^`]+)` \|/gm)].map((m) => `${m[1]} ${m[2]}`);

export function compareRoutes(inCode, page) {
  const listed = documented(page);
  return [
    ...inCode.filter((route) => !listed.includes(route)).map((route) => `${API}: ${route} is missing`),
    ...listed.filter((route) => !inCode.includes(route)).map((route) => `${API}: ${route} no longer exists`),
  ];
}

export function missingNames(names, page, file, what) {
  return [...new Set(names)]
    .filter((name) => !new RegExp(`\\b${name}\\b`).test(page))
    .map((name) => `${file}: ${what} ${name} is missing`);
}

// Each requirement must be compared with the code, and each comparison must
// belong to a requirement.
export function compareRequirements(requirements, matrix) {
  const rows = (text) => [...text.matchAll(/^\| (BR-\d+) \|/gm)].map((m) => m[1]);
  const [wanted, compared] = [rows(requirements), rows(matrix)];
  const twice = (list) => [...new Set(list.filter((id, i) => list.indexOf(id) !== i))];
  return [
    ...twice(wanted).map((id) => `${REQUIREMENTS}: ${id} is there twice`),
    ...twice(compared).map((id) => `${MATRIX}: ${id} is there twice`),
    ...wanted.filter((id) => !compared.includes(id)).map((id) => `${MATRIX}: ${id} is missing`),
    ...new Set(compared.filter((id) => !wanted.includes(id)).map((id) => `${MATRIX}: ${id} is not a requirement`)),
  ];
}

export function check(root = '.') {
  const git = (...patterns) =>
    execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...patterns], {
      cwd: root,
      encoding: 'utf8',
    })
      .split('\0')
      .filter((file) => file && existsSync(join(root, file)));
  const read = (file) => readFileSync(join(root, file), 'utf8');
  const documents = new Map(git('*.md').map((file) => [file, read(file)]));
  const tables = [...read('apps/api/prisma/schema.prisma').matchAll(/^model\s+(\w+)/gm)].map((m) => m[1]);
  const code = git('apps/api/src/*.ts', 'apps/tracker/lib/*.ts', 'apps/tracker/scripts/*.mjs', 'apps/web/src/*');
  const settings = [
    ...code.flatMap((file) => [...read(file).matchAll(/\benv\.([A-Z][A-Z_\d]+)\b/g)].map((m) => m[1])),
    ...git('*.env.example', '*.env.*.example').flatMap((file) =>
      [...read(file).matchAll(/^([A-Z][A-Z_\d]+)=/gm)].map((m) => m[1]),
    ),
  ];
  return [
    ...checkLinks(documents, (path) => existsSync(join(root, path))),
    ...[...documents].flatMap(([file, text]) => checkPrivate(file, text)),
    ...missingNames(tables, documents.get(DATABASE) ?? '', DATABASE, 'table'),
    ...missingNames(settings, documents.get(SETTINGS) ?? '', SETTINGS, 'setting'),
    ...compareRequirements(documents.get(REQUIREMENTS) ?? '', documents.get(MATRIX) ?? ''),
    ...compareRoutes(git('apps/api/src/*.controller.ts').flatMap((file) => routes(read(file))), documents.get(API) ?? ''),
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const problems = check();
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`${problems.length} documentation problem(s). See DOCUMENTATION_MAINTENANCE.md.`);
    process.exit(1);
  }
  console.log('Documents match the code.');
}
