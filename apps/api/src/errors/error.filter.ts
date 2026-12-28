import { type ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Request, Response } from 'express';

import { noteError, requestNumber } from './errors.js';

// Everything no other filter answers. Nest would write the whole error to the
// log, with what people typed in it, and answer without a number.
@Catch()
export class ErrorFilter extends BaseExceptionFilter {
  override handleUnknownError(error: unknown, host: ArgumentsHost) {
    noteError(error);
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      // Half an answer must not look like a whole one.
      noteError(error, undefined, true);
      response.destroy();
      return;
    }
    if (this.isHttpError(error)) {
      const { statusCode } = error;
      response
        .status(statusCode)
        .json({ statusCode, message: this.getHttpErrorMessage(error) });
      return;
    }
    const { originalUrl } = host.switchToHttp().getRequest<Request>();
    if (!originalUrl.startsWith('/api/v2')) {
      response
        .status(500)
        .json({ statusCode: 500, message: 'Internal server error' });
      return;
    }
    response
      .status(500)
      .setHeader('Cache-Control', 'private, no-store')
      .type('application/problem+json')
      .send(
        JSON.stringify({
          type: 'urn:tool-tracker:internal-error',
          title: 'Something went wrong.',
          status: 500,
          code: 'INTERNAL_ERROR',
          requestId: requestNumber(),
          retryable: false,
        }),
      );
  }
}
