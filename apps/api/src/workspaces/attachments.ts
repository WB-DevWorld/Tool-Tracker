import type { Request } from 'express';

import { Problem } from './problem.js';

const MAX_NAME = 160;

// A file's name as people see it: no paths, control characters or marks that
// make one kind of file look like another. A long name keeps its ending.
export function fileName(raw: string) {
  const name = raw
    .normalize('NFC')
    .replace(/[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu, '')
    .replace(/[/\\]/gu, '-')
    .trim();
  if (!name || /^\.+$/u.test(name))
    throw new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
      { pointer: '/name', code: 'fileName' },
    ]);
  if (name.length <= MAX_NAME) return name;
  const ending = /\.[^.]{1,16}$/u.exec(name)?.[0] ?? '';
  return (
    name
      .slice(0, MAX_NAME - ending.length)
      .replace(/[\uD800-\uDBFF]$/u, '')
      .trimEnd() + ending
  );
}

// Takes in a request's bytes, and stops at the limit.
export async function readFile(request: Request, limit: number) {
  if (Number(request.headers['content-length'] ?? 0) > limit)
    throw new Problem(413);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw new Problem(413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
