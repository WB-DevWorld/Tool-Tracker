import { ParseUUIDPipe, ValidationPipe } from '@nestjs/common';
import type { Response } from 'express';

import { Problem, fieldErrors } from './problem.js';

const options = {
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
};
export const query = new ValidationPipe({
  ...options,
  exceptionFactory: (errors) =>
    new Problem(
      400,
      'INVALID_REQUEST',
      'The request is not valid.',
      fieldErrors(errors),
    ),
});
export const body = new ValidationPipe({
  ...options,
  exceptionFactory: (errors) =>
    new Problem(
      422,
      'VALIDATION_FAILED',
      'Some fields need attention.',
      fieldErrors(errors),
    ),
});
export const uuid = new ParseUUIDPipe({
  exceptionFactory: () =>
    new Problem(404, 'NOT_FOUND', 'This item is unavailable.'),
});
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function etag(response: Response, revision: number) {
  response.setHeader('ETag', `"${revision}"`);
}

export function idempotencyKey(key: string | undefined) {
  if (!key || !UUID.test(key))
    throw new Problem(
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
      'Send a UUID Idempotency-Key header.',
    );
  return key.toLowerCase();
}

// The quoted revision from If-Match, such as "5".
export function revision(ifMatch: string | undefined) {
  if (!ifMatch) throw new Problem(428);
  const match = /^"([0-9]{1,9})"$/.exec(ifMatch);
  if (!match)
    throw new Problem(
      400,
      'INVALID_IF_MATCH',
      'If-Match must be a quoted revision, such as "5".',
    );
  return Number(match[1]);
}
