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

import {
  PageQuery,
  PaymentInput,
  RenewalInput,
  ReversalInput,
  SettlementInput,
} from './dto.js';
import {
  PaymentsService,
  paymentBody,
  renewalBody,
} from './payments.service.js';
import { body, idempotencyKey, query, revision, uuid } from './pipes.js';
import { ProblemFilter } from './problem.js';

// Payment history and renewal confirmations of one subscription. These are
// records only: nothing here charges, refunds or contacts a vendor.
@Controller('api/v2/workspaces/:workspaceId/subscriptions/:subscriptionId')
@UseFilters(ProblemFilter)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payments')
  @Header('Cache-Control', 'private, no-store')
  list(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Query(query) page: PageQuery,
  ) {
    return this.payments.payments(
      workspaceId,
      session.user.id,
      subscriptionId,
      page,
    );
  }

  @Post('payments')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async record(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: PaymentInput,
  ) {
    return paymentBody(
      await this.payments.recordPayment(
        workspaceId,
        session.user.id,
        subscriptionId,
        idempotencyKey(key),
        revision(ifMatch),
        input,
      ),
    );
  }

  // Pays toward or waives the current period, moving the schedule on once
  // the period is settled.
  @Post('settlements')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async settle(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: SettlementInput,
  ) {
    return paymentBody(
      await this.payments.settle(
        workspaceId,
        session.user.id,
        subscriptionId,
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
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('paymentId', uuid) paymentId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: ReversalInput,
  ) {
    return paymentBody(
      await this.payments.reverse(
        workspaceId,
        session.user.id,
        subscriptionId,
        paymentId,
        idempotencyKey(key),
        revision(ifMatch),
        input,
      ),
    );
  }

  @Get('renewals')
  @Header('Cache-Control', 'private, no-store')
  renewals(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Query(query) page: PageQuery,
  ) {
    return this.payments.renewals(
      workspaceId,
      session.user.id,
      subscriptionId,
      page,
    );
  }

  @Post('renewals')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async renew(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: RenewalInput,
  ) {
    return renewalBody(
      await this.payments.renew(
        workspaceId,
        session.user.id,
        subscriptionId,
        idempotencyKey(key),
        revision(ifMatch),
        input,
      ),
    );
  }
}
