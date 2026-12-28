import type { NextFunction, Request, Response } from 'express';

import { requestNumber } from './errors/index.js';

// PostgreSQL can't store the zero character, nor half of a two-part character
// (such as part of an emoji) inside JSON. Nobody types either.
const storable = (text: string) =>
  !text.includes('\0') && !/\p{Surrogate}/u.test(text);

// Where the first text that can't be stored is, as a JSON pointer.
export function unstorable(value: unknown, pointer = ''): string | undefined {
  if (typeof value === 'string') return storable(value) ? undefined : pointer;
  if (!value || typeof value !== 'object') return undefined;
  for (const [key, inner] of Object.entries(value)) {
    // A bad name is reported at its parent, so the answer stays readable.
    if (!storable(key)) return pointer;
    const found = unstorable(inner, `${pointer}/${key}`);
    if (found !== undefined) return found;
  }
  return undefined;
}

// Refuses such text at the door, so it can't fail later as a server error.
export function refuseUnstorable(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  const inAddress = /%00/.test(request.originalUrl);
  const pointer = inAddress ? undefined : unstorable(request.body);
  if (!inAddress && pointer === undefined) return next();
  const status = inAddress ? 400 : 422;
  const code = inAddress ? 'INVALID_REQUEST' : 'VALIDATION_FAILED';
  response
    .status(status)
    .setHeader('Cache-Control', 'private, no-store')
    .type('application/problem+json')
    .send(
      JSON.stringify({
        type: `urn:tool-tracker:${code.toLowerCase().replaceAll('_', '-')}`,
        title: "The text has a character that can't be saved.",
        status,
        code,
        requestId: requestNumber(),
        retryable: false,
        ...(inAddress ? {} : { errors: [{ pointer, code: 'character' }] }),
      }),
    );
}
