import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UseFilters,
} from '@nestjs/common';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { PageQuery, ReversalInput, SettlementInput } from './dto.js';
import { body, idempotencyKey, query, revision, uuid } from './pipes.js';
import { ProblemFilter } from './problem.js';
import {
  RecordPaymentsService,
  recordPaymentBody,
} from './record-payments.service.js';

// The payment history of one expense record. Each line moves the record's
// revision on, so these take the record's ETag in If-Match.
@Controller('api/v2/workspaces/:workspaceId/records/:recordId')
@UseFilters(ProblemFilter)
export class RecordPaymentsController {
  constructor(private readonly payments: RecordPaymentsService) {}

  @Get('payments')
  @Header('Cache-Control', 'private, no-store')
  list(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('recordId', uuid) recordId: string,
    @Query(query) page: PageQuery,
  ) {
    return this.payments.payments(workspaceId, session.user.id, recordId, page);
  }

  @Post('settlements')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async settle(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('recordId', uuid) recordId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: SettlementInput,
  ) {
    return recordPaymentBody(
      await this.payments.settle(
        workspaceId,
        session.user.id,
        recordId,
        idempotencyKey(key),
        revision(ifMatch),
        input,
      ),
    );
  }

  @Post('payments/:paymentId/reversals')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async reverse(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('recordId', uuid) recordId: string,
    @Param('paymentId', uuid) paymentId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: ReversalInput,
  ) {
    return recordPaymentBody(
      await this.payments.reverse(
        workspaceId,
        session.user.id,
        recordId,
        paymentId,
        idempotencyKey(key),
        revision(ifMatch),
        input,
      ),
    );
  }
}
