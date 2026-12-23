#!/usr/bin/env node
// Checks the "Quality gate" section of a pull request description.
// See docs/quality/QUALITY-GATE.md. Usage:
//   node deploy/scripts/quality-gate.mjs <file-with-pr-body>
//   node deploy/scripts/quality-gate.mjs --event "$GITHUB_EVENT_PATH"
import { readFileSync } from 'node:fs';

export const QUESTIONS = ['Q01', 'Q02', 'Q03', 'Q04', 'Q05', 'Q06', 'Q07', 'Q08', 'Q09', 'Q10'];
const RESULTS = ['Verified', 'Failed', 'Unknown', 'N/A'];
const EXEMPT_AUTHORS = new Set(['dependabot[bot]']);

export function checkGate(body) {
  const errors = [];
  const text = String(body ?? '').replace(/<!--[\s\S]*?-->/g, '');
  const counts = Object.fromEntries(RESULTS.map((r) => [r, 0]));
  for (const id of QUESTIONS) {
    const lines = text.split(/\r?\n/).filter((l) => new RegExp(`^\\s*[-*]\\s*${id}\\b`).test(l));
    if (lines.length === 0) { errors.push(`${id}: missing. Add a line "- ${id} <name>: <result> — <note>".`); continue; }
    if (lines.length > 1) { errors.push(`${id}: answered more than once.`); continue; }
    const match = lines[0].match(/^\s*[-*]\s*Q\d\d\b[^:]*:\s*(\S+(?:\/\S+)?)\s*(?:—|–|-{1,2})\s*(.*)$/);
    if (!match) { errors.push(`${id}: use "<result> — <note>".`); continue; }
    const [, result, note] = match;
    if (!RESULTS.includes(result)) { errors.push(`${id}: result "${result}" must be one of ${RESULTS.join(', ')}.`); continue; }
    if (note.trim().length < 5) errors.push(`${id}: add a short note explaining the ${result} result.`);
    if (result === 'Failed' && !/\bEA-\d{3,}\b/.test(note)) errors.push(`${id}: a Failed result must name its EA- finding in docs/quality/EXPERIENCE-AUDIT.md.`);
    counts[result] += 1;
  }
  return { ok: errors.length === 0, errors, counts };
}

function main(argv) {
  let body; let author = '';
  if (argv[0] === '--event') {
    const event = JSON.parse(readFileSync(argv[1], 'utf8'));
    body = event.pull_request?.body ?? '';
    author = event.pull_request?.user?.login ?? '';
  } else if (argv[0]) {
    body = readFileSync(argv[0], 'utf8');
  } else {
    console.error('Usage: quality-gate.mjs <file> | --event <event.json>');
    return 2;
  }
  if (EXEMPT_AUTHORS.has(author)) { console.log(`Quality gate: ${author} pull requests are exempt.`); return 0; }
  const { ok, errors, counts } = checkGate(body);
  const summary = RESULTS.map((r) => `${r} ${counts[r]}`).join(' · ');
  if (!ok) {
    console.error('Quality gate incomplete. See docs/quality/QUALITY-GATE.md');
    for (const e of errors) console.error(`  - ${e}`);
    return 1;
  }
  console.log(`Quality gate answered: ${summary}`);
  if (counts.Unknown) console.log(`${counts.Unknown} question(s) are still Unknown. Reviewers decide whether that is acceptable for this change.`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
