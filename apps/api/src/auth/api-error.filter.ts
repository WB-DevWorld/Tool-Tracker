import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import { APIError } from 'better-auth/api';
import type { Response } from 'express';

// The session guard asks Better Auth, whose errors Nest would report as 500.
// This keeps their status, so "try again shortly" stays a 503.
@Catch(APIError)
export class ApiErrorFilter implements ExceptionFilter {
  catch(error: APIError, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(error.statusCode)
      .setHeader('Cache-Control', 'private, no-store')
      .type('application/problem+json')
      .send(
        JSON.stringify({
          type: 'about:blank',
          title: error.body?.message ?? 'The request failed.',
          status: error.statusCode,
          code: error.body?.code ?? 'ERROR',
          retryable: error.statusCode === 503,
        }),
      );
  }
}
