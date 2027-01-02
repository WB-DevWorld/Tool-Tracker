// The error log. When the app itself failed, the answer carries a short number
// in X-Error-Number. The same number is written to the log and the error_logs
// table with what went wrong, so someone who quotes it can be helped.
//
// Nothing personal is kept: no message of an error (it can hold what people
// typed), no address of a page or person, no account, no workspace.
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomInt } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';

import type { PrismaClient } from '../generated/prisma/client.js';

const DAY = 86_400_000;
export const KEEP_DAYS = 90;
// A fault that repeats must not fill the database. The log has them all.
const ROWS_A_MINUTE = 30;

type Failure = {
  number: string;
  error?: unknown;
  code?: string;
  // Written down although the status is below 500.
  keep?: boolean;
  // A crash in the browser that this request reports.
  page?: PageError;
};

type PageError = { kind: string; view: string; places: string[] };

const current = new AsyncLocalStorage<Failure>();

// Nine digits in threes: easy to read out, and hardly ever given twice.
export function errorNumber() {
  return String(randomInt(1e9))
    .padStart(9, '0')
    .replace(/(...)(...)/, '$1-$2-');
}

// The number of the request being answered.
export const requestNumber = () => current.getStore()?.number ?? errorNumber();

// Remembers why the request being answered failed.
export function noteError(error: unknown, code?: string, keep = false) {
  const failure = current.getStore();
  if (failure) Object.assign(failure, { error, code, keep });
}

// Records a crash in the browser under this request's number.
export function notePageError(page: PageError) {
  const failure = current.getStore();
  if (failure) Object.assign(failure, { page, keep: true });
}

const word = (value: unknown) =>
  typeof value === 'string' && /^[\w-]{1,60}$/.test(value) ? value : '';

// The kind of an error and of what caused it, without their messages:
// "PrismaClientKnownRequestError P2002 < DriverAdapterError".
export function errorKind(error: unknown): string {
  const kinds: string[] = [];
  let next = error;
  while (next && kinds.length < 4) {
    const { name, code, cause } = Object(next) as Record<string, unknown>;
    kinds.push(
      [next instanceof Error ? word(name) || 'Error' : typeof next, word(code)]
        .filter(Boolean)
        .join(' '),
    );
    next = cause;
  }
  return kinds.join(' < ');
}

// Where it happened: the innermost places in our own code, or in a package
// when none is ours. The message at the top of a stack is cut off first.
export function errorPlaces(error: unknown): string[] {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return [];
  const { stack, message } = error;
  const start = message ? stack.indexOf(message) : 0;
  if (start < 0) return [];
  const places = stack
    .slice(start + message.length)
    .split('\n')
    .map((line) => /^\s+at (?:(.+) \()?([^()]+:\d+:\d+)\)?$/.exec(line))
    .filter((found) => found !== null)
    .map(([, name, file]) =>
      [name, file.replace(/^.*(?=node_modules\/)|^.*?\/(?=(?:dist|src)\/)/, '')]
        .filter(Boolean)
        .join(' '),
    );
  const ours = places.filter((place) => !/node_modules|node:/.test(place));
  return (ours.length ? ours : places).slice(0, 5);
}

// The route as it is written in the code, never the address that was asked
// for: that can hold a share link or what someone searched for.
export function routeOf(request: Request) {
  const route = (request.route as { path?: unknown } | undefined)?.path;
  if (typeof route === 'string' && route.startsWith('/api/')) return route;
  return request.originalUrl
    .split('?')[0]
    .split('/')
    .slice(0, 8)
    .map((part) => (/^([a-z-]{0,24}|v\d)$/.test(part) ? part : ':value'))
    .join('/');
}

// Called once a day by the clean-up (src/clean-up.service.ts).
export const removeOldErrors = (
  prisma: Pick<PrismaClient, 'errorLog'>,
  now: number,
) =>
  prisma.errorLog.deleteMany({
    where: { at: { lt: new Date(now - KEEP_DAYS * DAY) } },
  });

export function errorLog(
  prisma: Pick<PrismaClient, 'errorLog'>,
  write: (line: string) => void = console.error,
) {
  let since = 0;
  let rows = 0;

  async function save(data: {
    number: string;
    at: Date;
    status: number;
    code: string;
    method: string;
    route: string;
    kind: string;
    places: string[];
  }) {
    write(JSON.stringify({ event: 'error', ...data }));
    if (Date.now() - since >= 60_000) {
      since = Date.now();
      rows = 0;
    }
    if (++rows > ROWS_A_MINUTE) return;
    try {
      await prisma.errorLog.create({ data });
    } catch (error) {
      // Often the database is the fault. The line above has the number.
      write(
        JSON.stringify({
          event: 'error-not-saved',
          number: data.number,
          kind: errorKind(error),
        }),
      );
    }
  }

  return (request: Request, response: Response, next: NextFunction) => {
    const failure: Failure = { number: errorNumber() };
    // Decided once, when the answer starts: a number that a person is shown is
    // always one that was written down.
    const writeHead = response.writeHead.bind(response);
    response.writeHead = ((...args: Parameters<typeof writeHead>) => {
      failure.keep ||= args[0] >= 500;
      if (failure.keep) response.setHeader('X-Error-Number', failure.number);
      return writeHead(...args);
    }) as typeof response.writeHead;
    response.once('close', () => {
      if (!failure.keep) return;
      const { number, page } = failure;
      const at = new Date();
      if (page) {
        const { kind, view, places } = page;
        void save({
          number,
          at,
          status: 0,
          code: 'BROWSER',
          method: 'PAGE',
          route: `#/${view}`,
          kind,
          places,
        });
        return;
      }
      void save({
        number,
        at,
        status: response.statusCode,
        code: failure.code ?? '',
        method: request.method.slice(0, 10),
        route: routeOf(request),
        kind: errorKind(failure.error),
        places: errorPlaces(failure.error),
      });
    });
    current.run(failure, next);
  };
}

// For the sign-in library, which would write whole errors to the log. An error
// it writes is a failure whatever it answers: a save that fails at sign-up is
// a 422, as if the person had made a mistake.
export function safeLog(level: string, message: unknown, ...rest: unknown[]) {
  const error = [message, ...rest].find((value) => value instanceof Error);
  if (error) noteError(error, undefined, true);
  const text =
    typeof message === 'string' &&
    message.length <= 200 &&
    !/[\n@]/.test(message)
      ? message.split('?')[0]
      : 'details left out';
  console.error(
    `[Better Auth] ${level}: ${[text, error && errorKind(error)].filter(Boolean).join(' · ')}`,
  );
}
