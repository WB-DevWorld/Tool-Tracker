import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import type { Response } from 'express';

import { noteError, requestNumber } from '../errors/index.js';

export type ProblemField = { pointer: string; code: string };

const codes: Record<number, [code: string, title: string]> = {
  400: ['INVALID_REQUEST', 'The request is not valid.'],
  401: ['UNAUTHENTICATED', 'Sign in to continue.'],
  403: ['FORBIDDEN', 'Your role does not allow this action.'],
  404: ['NOT_FOUND', 'This item is unavailable.'],
  409: ['CONFLICT', 'The request conflicts with an earlier one.'],
  412: [
    'STALE_REVISION',
    'The record changed. Review the newer version before saving.',
  ],
  413: ['TOO_LARGE', 'The request is too large.'],
  422: ['VALIDATION_FAILED', 'Some fields need attention.'],
  428: ['PRECONDITION_REQUIRED', 'Send If-Match with the revision you read.'],
  429: ['RATE_LIMITED', 'Too many requests. Try again shortly.'],
};

// An HTTP error carrying the RFC 9457 problem fields of the /api/v2 contract.
export class Problem extends HttpException {
  constructor(
    status: number,
    readonly code = (codes[status] ?? ['ERROR'])[0],
    title = (codes[status] ?? ['', 'The request failed.'])[1],
    readonly errors?: ProblemField[],
  ) {
    super(title, status);
  }
}

export function fieldErrors(
  errors: ValidationError[],
  prefix = '',
): ProblemField[] {
  return errors.flatMap((error) => {
    const pointer = `${prefix}/${error.property}`;
    const own = Object.keys(error.constraints ?? {}).map((rule) => ({
      pointer,
      code: rule,
    }));
    return [...own, ...fieldErrors(error.children ?? [], pointer)];
  });
}

// Refusals the tracker can't explain to the person, because only a fault in the
// tracker leads to them. They go into the error log like a failure.
const OUR_FAULT = [400, 428];

// Writes every HTTP error on /api/v2 as application/problem+json. Messages are
// fixed per status so internal details never reach the client.
@Catch(HttpException)
export class ProblemFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception.getStatus();
    const [fallbackCode, fallbackTitle] = codes[status] ?? [
      'ERROR',
      'The request failed.',
    ];
    const problem = exception instanceof Problem ? exception : undefined;
    const code = problem?.code ?? fallbackCode;
    noteError(exception, code, OUR_FAULT.includes(status));
    const errors = problem?.errors?.slice(0, 100);
    response
      .status(status)
      .setHeader('Cache-Control', 'private, no-store')
      .type('application/problem+json')
      .send(
        JSON.stringify({
          type: `urn:tool-tracker:${code.toLowerCase().replaceAll('_', '-')}`,
          title: problem ? problem.message : fallbackTitle,
          status,
          code,
          requestId: requestNumber(),
          retryable: status === 429 || status === 503,
          ...(errors?.length ? { errors } : {}),
        }),
      );
  }
}
