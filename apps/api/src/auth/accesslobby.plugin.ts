// "Continue with AccessLobby" beside email and password. AccessLobby says who
// the person is; what they may do stays with Tool Tracker. The endpoints and
// the session check plug into Better Auth, so every API route that asks for a
// session gets the check too.
import { Logger } from '@nestjs/common';
import type { BetterAuthPlugin } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import {
  generateRandomString,
  symmetricDecrypt,
  symmetricEncrypt,
} from 'better-auth/crypto';
import { z } from 'zod';

import {
  type AccessLobbySession,
  Prisma,
  type PrismaClient,
} from '../generated/prisma/client.js';
import {
  AccessLobby,
  type AccessLobbyConfig,
  AccessLobbyError,
  type Arrival,
  type Flow,
  type Refusal,
} from './accesslobby.js';

const log = new Logger('AccessLobby');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const CHECK_EVERY = 30 * SECOND;
const RETRY_EVERY = 15 * SECOND;
// Longer than the five minutes between the checks an open page makes while the
// person works, so one of them always renews a 15-minute receipt in time.
const RENEW_BEFORE = 7 * MINUTE;
// How long a session may go on while AccessLobby can't be reached.
const GRACE = 90 * SECOND;
const LONGEST = 12 * 60 * MINUTE;
const FLOW_SECONDS = 30 * 60;

type State = 'active' | 'ended' | 'unavailable';

export const accessLobby = (options: {
  prisma: PrismaClient;
  secret: string;
  webOrigin: string;
  passwords: boolean;
  config?: AccessLobbyConfig;
}) => {
  const { prisma, secret, webOrigin, passwords, config } = options;
  const lobby = config && new AccessLobby(config);
  const seal = (data: string) => symmetricEncrypt({ key: secret, data });
  const open = (data: string) => symmetricDecrypt({ key: secret, data });

  // One check per session at a time. After a failed one, wait a little.
  const running = new Map<string, Promise<State>>();
  const failedAt = new Map<string, number>();

  // Renew a short receipt in its last seven minutes, or after it ran out while
  // the person was away.
  const renewable = (row: AccessLobbySession) =>
    !!row.refreshToken &&
    Date.now() >= row.receiptExpiresAt.getTime() - RENEW_BEFORE;

  function settled(row: AccessLobbySession): State | undefined {
    const now = Date.now();
    if (!lobby || now >= row.endsAt.getTime()) return 'ended';
    if (renewable(row)) return undefined;
    if (now >= row.receiptExpiresAt.getTime()) return 'ended';
    const age = now - row.checkedAt.getTime();
    return age >= 0 && age < CHECK_EVERY ? 'active' : undefined;
  }

  async function check(row: AccessLobbySession): Promise<State> {
    const { sessionId } = row;
    if (settled(row) === 'active') return 'active';
    let work = running.get(sessionId);
    if (!work) {
      work = inspect(sessionId).finally(() => running.delete(sessionId));
      running.set(sessionId, work);
    }
    return work;
  }

  async function inspect(sessionId: string): Promise<State> {
    // Read again: the check before this one may have renewed the receipt.
    const row = await prisma.accessLobbySession.findUnique({
      where: { sessionId },
    });
    if (!row) return 'ended';
    const known = settled(row);
    if (known) return known;
    const now = Date.now();
    const expired = now >= row.receiptExpiresAt.getTime();
    const holding = () => {
      const held = Date.now() - row.checkedAt.getTime();
      return !expired && held >= 0 && held < GRACE ? 'active' : 'unavailable';
    };
    if (now - (failedAt.get(sessionId) ?? -Infinity) < RETRY_EVERY)
      return holding();
    try {
      if (renewable(row)) {
        const renewed = await renew(row);
        if (renewed) return renewed;
        if (expired) return 'unavailable';
      }
      if (!(await lobby!.active(await open(row.receipt)))) return 'ended';
      await prisma.accessLobbySession.updateMany({
        where: { sessionId },
        data: { checkedAt: new Date(now) },
      });
      failedAt.delete(sessionId);
      return 'active';
    } catch (error) {
      if (!(error instanceof AccessLobbyError)) throw error;
      if (['denied', 'suspended', 'ended', 'closed'].includes(error.kind))
        return 'ended';
      if (failedAt.size > 10_000) failedAt.clear();
      failedAt.set(sessionId, now);
      return holding();
    }
  }

  // Undefined means another request took the token first.
  async function renew(row: AccessLobbySession): Promise<State | undefined> {
    const { sessionId, refreshToken } = row;
    // Don't spend the token while the sign-in service is plainly down.
    await lobby!.reach();
    // Give the token up before using it: it works once, and using it twice
    // ends the person's sign-in.
    const taken = await prisma.accessLobbySession.updateMany({
      where: { sessionId, refreshToken },
      data: { refreshToken: null },
    });
    if (!taken.count) return undefined;
    const identity = await prisma.accessLobbyIdentity.findFirst({
      where: { user: { sessions: { some: { id: sessionId } } } },
    });
    if (!identity) return 'ended';
    const startedAt = new Date();
    try {
      const next = await lobby!.renew(
        await open(refreshToken!),
        identity.subject,
        async (token) => {
          await prisma.accessLobbySession.updateMany({
            where: { sessionId },
            data: { refreshToken: await seal(token) },
          });
        },
      );
      await prisma.accessLobbySession.updateMany({
        where: { sessionId },
        data: {
          receipt: await seal(next.receipt),
          receiptExpiresAt: next.receiptExpiresAt,
          checkedAt: startedAt,
        },
      });
      failedAt.delete(sessionId);
      return 'active';
    } catch (error) {
      if (error instanceof AccessLobbyError && error.kind === 'expired') {
        const idle = Math.round(
          (startedAt.getTime() - row.checkedAt.getTime()) / MINUTE,
        );
        log.log(
          `AccessLobby refused a renewal ${idle} minutes after the last check; the person signs in again`,
        );
        return 'ended';
      }
      throw error;
    }
  }

  const back = (key: 'sign-in' | 'connect', value: string) =>
    `${webOrigin}/?${key}=${value}#/${key === 'connect' || value === 'done' ? 'overview' : 'welcome'}`;
  const settings = () => {
    if (!lobby) throw new APIError('NOT_FOUND');
    return lobby;
  };

  async function createAccount(arrival: Arrival) {
    const { issuer } = config!;
    const known = await prisma.accessLobbyIdentity.findFirst({
      where: {
        issuer,
        OR: [{ subject: arrival.subject }, { personId: arrival.personId }],
      },
      include: { user: true },
    });
    if (known) {
      if (
        known.subject !== arrival.subject ||
        known.personId !== arrival.personId
      )
        throw new AccessLobbyError('linked-elsewhere', 'identity_conflict');
      const { user } = known;
      // Follow name and email changes, unless another account has the email.
      const taken =
        user.email !== arrival.email &&
        (await prisma.user.findUnique({ where: { email: arrival.email } }));
      return prisma.user.update({
        where: { id: user.id },
        data: {
          name: arrival.name,
          ...(taken ? {} : { email: arrival.email, emailVerified: true }),
        },
      });
    }
    try {
      return await prisma.user.create({
        data: {
          id: generateRandomString(32, 'a-z', 'A-Z', '0-9'),
          email: arrival.email,
          name: arrival.name,
          emailVerified: true,
          accessLobby: {
            create: {
              issuer,
              subject: arrival.subject,
              personId: arrival.personId,
            },
          },
        },
      });
    } catch (error) {
      // A matching email proves nothing, so never join the accounts here.
      if (duplicate(error))
        throw new AccessLobbyError('account-exists', 'email_in_use');
      throw error;
    }
  }

  async function connectAccount(userId: string, arrival: Arrival) {
    try {
      await prisma.accessLobbyIdentity.create({
        data: {
          userId,
          issuer: config!.issuer,
          subject: arrival.subject,
          personId: arrival.personId,
        },
      });
    } catch (error) {
      if (duplicate(error))
        throw new AccessLobbyError('linked-elsewhere', 'identity_conflict');
      throw error;
    }
  }

  return {
    id: 'accesslobby',
    endpoints: {
      accessLobbyOptions: createAuthEndpoint(
        '/accesslobby/options',
        { method: 'GET', requireHeaders: true },
        async (ctx) => {
          const session = await getSessionFromCtx(ctx);
          const user =
            session &&
            (await prisma.user.findUnique({
              where: { id: session.user.id },
              select: {
                accessLobby: { select: { userId: true } },
                accounts: {
                  where: { providerId: 'credential' },
                  select: { id: true },
                },
                sessions: {
                  where: { id: session.session.id },
                  select: { accessLobby: { select: { sessionId: true } } },
                },
              },
            }));
          return ctx.json({
            accessLobby: !!lobby,
            passwords,
            web: config?.web ?? null,
            // Only for the person who is signed in.
            connected: !!user?.accessLobby,
            hasPassword: !!user?.accounts.length,
            viaAccessLobby: !!user?.sessions[0]?.accessLobby,
          });
        },
      ),

      accessLobbySignIn: createAuthEndpoint(
        '/accesslobby/sign-in',
        {
          method: 'GET',
          requireHeaders: true,
          query: z.object({
            create: z.string().optional(),
            again: z.string().optional(),
            connect: z.string().optional(),
          }),
        },
        async (ctx) => {
          const key = ctx.query.connect ? 'connect' : 'sign-in';
          let target: string;
          try {
            let connect: string | undefined;
            if (ctx.query.connect) {
              connect = (await getSessionFromCtx(ctx))?.session.id;
              if (!connect)
                throw new AccessLobbyError('expired', 'not_signed_in');
            }
            const { url, flow } = await settings().start({
              create: !!ctx.query.create,
              again: !!ctx.query.again,
              connect,
            });
            const cookie = ctx.context.createAuthCookie('accesslobby_flow', {
              maxAge: FLOW_SECONDS,
            });
            ctx.setCookie(
              cookie.name,
              await seal(JSON.stringify(flow)),
              cookie.attributes,
            );
            target = url;
          } catch (error) {
            target = back(key, refusal(error, ctx.context.logger));
          }
          throw ctx.redirect(target);
        },
      ),

      accessLobbyCallback: createAuthEndpoint(
        '/accesslobby/callback',
        { method: 'GET', requireRequest: true },
        async (ctx) => {
          const cookie = ctx.context.createAuthCookie('accesslobby_flow');
          const sealed = ctx.getCookie(cookie.name);
          ctx.setCookie(cookie.name, '', { ...cookie.attributes, maxAge: 0 });
          const flow = sealed
            ? await open(sealed).then(
                (value) => JSON.parse(value) as Flow,
                () => undefined,
              )
            : undefined;
          const fresh =
            flow && Date.now() - flow.startedAt < FLOW_SECONDS * SECOND
              ? flow
              : undefined;
          const key = flow?.connect ? 'connect' : 'sign-in';
          let outcome = 'done';
          try {
            const arrival = await settings().finish(
              new URL(ctx.request.url).searchParams,
              fresh,
            );
            const current = await getSessionFromCtx(ctx);
            if (flow?.connect) {
              // Both proofs together: the session that asked, still signed
              // in, and the AccessLobby sign-in that just finished.
              if (current?.session.id !== flow.connect)
                throw new AccessLobbyError('expired', 'session_changed');
              await connectAccount(current.user.id, arrival);
            } else {
              const user = await createAccount(arrival);
              // Whoever was signed in here before leaves completely.
              if (current)
                await ctx.context.internalAdapter.deleteSession(
                  current.session.token,
                );
              const endsAt = new Date(
                arrival.long ? arrival.receiptExpiresAt : Date.now() + LONGEST,
              );
              const session = await ctx.context.internalAdapter.createSession(
                user.id,
                true,
                { expiresAt: endsAt },
                true,
              );
              await prisma.accessLobbySession.create({
                data: {
                  sessionId: session.id,
                  receipt: await seal(arrival.receipt),
                  receiptExpiresAt: arrival.receiptExpiresAt,
                  checkedAt: new Date(),
                  refreshToken:
                    !arrival.long && arrival.refreshToken
                      ? await seal(arrival.refreshToken)
                      : null,
                  endsAt,
                },
              });
              await setSessionCookie(ctx, { session, user }, true);
            }
          } catch (error) {
            outcome = refusal(error, ctx.context.logger);
          }
          // Right after signing out everywhere, AccessLobby can still offer the
          // sign-in that just ended. Ask it for a new one, once.
          if (outcome === 'ended' && flow && !flow.connect && !flow.again)
            throw ctx.redirect(
              `${webOrigin}/api/auth/accesslobby/sign-in?again=1`,
            );
          throw ctx.redirect(back(key, outcome));
        },
      ),

      // Signs out of Tool Tracker and of every connected app in this browser.
      accessLobbySignOut: createAuthEndpoint(
        '/accesslobby/sign-out',
        { method: 'POST', requireHeaders: true },
        async (ctx) => {
          const current = await getSessionFromCtx(ctx);
          if (!current) throw new APIError('UNAUTHORIZED');
          const url = await settings()
            .logoutUrl()
            .catch(() => undefined);
          const row = await prisma.accessLobbySession.findUnique({
            where: { sessionId: current.session.id },
          });
          let everywhere = !!url;
          if (row)
            await settings()
              .end(await open(row.receipt))
              .catch(() => (everywhere = false));
          await ctx.context.internalAdapter.deleteSession(
            current.session.token,
          );
          return ctx.json({ url: url ?? null, everywhere });
        },
      ),

      accessLobbyDisconnect: createAuthEndpoint(
        '/accesslobby/disconnect',
        { method: 'POST', requireHeaders: true },
        async (ctx) => {
          const current = await getSessionFromCtx(ctx);
          if (!current) throw new APIError('UNAUTHORIZED');
          const userId = current.user.id;
          const password = await prisma.account.findFirst({
            where: { userId, providerId: 'credential' },
          });
          // Never remove someone's only way in.
          if (!passwords || !password)
            throw new APIError('CONFLICT', { code: 'ONLY_SIGN_IN' });
          await prisma.$transaction([
            prisma.accessLobbyIdentity.deleteMany({ where: { userId } }),
            prisma.session.deleteMany({
              where: { userId, accessLobby: { isNot: null } },
            }),
          ]);
          return ctx.json({ success: true });
        },
      ),
    },

    hooks: {
      before: [
        {
          // Everything that could use a session, except leaving.
          matcher: (ctx) => ctx.path !== '/sign-out',
          handler: createAuthMiddleware(async (ctx) => {
            if (!ctx.headers) return;
            const token = await ctx.getSignedCookie(
              ctx.context.authCookies.sessionToken.name,
              ctx.context.secret,
            );
            if (!token) return;
            const row = await prisma.accessLobbySession.findFirst({
              where: { session: { token } },
            });
            if (!row) return;
            const state = await check(row);
            // The endpoint then finds no session and answers for itself.
            if (state === 'ended')
              await ctx.context.internalAdapter.deleteSession(token);
            // Not "signed out": the same session works again once
            // AccessLobby answers.
            if (
              state === 'unavailable' &&
              !ctx.path.startsWith('/accesslobby/')
            )
              throw new APIError('SERVICE_UNAVAILABLE', {
                code: 'SIGN_IN_CHECK_UNAVAILABLE',
                message:
                  'Your sign-in could not be checked. Try again shortly.',
              });
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
};

const duplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

function refusal(
  error: unknown,
  logger: { error: (message: string, ...rest: unknown[]) => void },
): Refusal {
  if (error instanceof AccessLobbyError) {
    logger.error(error.message, error.requestId ?? '');
    return error.kind;
  }
  if (error instanceof APIError) throw error;
  logger.error('AccessLobby sign-in failed', error);
  return 'unavailable';
}
