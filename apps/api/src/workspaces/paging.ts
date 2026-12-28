import { createHash } from 'node:crypto';

import { unstorable } from '../plain-text.js';
import { Problem } from './problem.js';

export const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Opaque cursor bound to the actor, workspace, filters and order, so a cursor
// cannot be replayed against a different search.
export function encodeCursor(scope: string, key: [string, string]) {
  return Buffer.from(JSON.stringify([scope, ...key])).toString('base64url');
}
export function decodeCursor(cursor: string, scope: string): [string, string] {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      Array.isArray(value) &&
      value.length === 3 &&
      value.every((part) => typeof part === 'string') &&
      unstorable(value) === undefined &&
      value[0] === scope
    )
      return [value[1], value[2]];
  } catch {
    /* reported below */
  }
  throw new Problem(400, 'INVALID_CURSOR', 'Start the search again.');
}
export function dateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    throw new Problem(400, 'INVALID_CURSOR', 'Start the search again.');
  return date;
}

export const unavailable = () =>
  new Problem(404, 'NOT_FOUND', 'This item is unavailable.');
