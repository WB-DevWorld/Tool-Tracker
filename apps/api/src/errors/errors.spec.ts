import { EventEmitter } from 'node:events';

import type { Request, Response } from 'express';

import {
  errorKind,
  errorLog,
  errorNumber,
  errorPlaces,
  noteError,
  routeOf,
  safeLog,
} from './errors.js';

const typed = 'ama@example.com paid 500';

function failing() {
  const cause = Object.assign(new TypeError(typed), { code: '23505' });
  return Object.assign(
    new Error(`${typed}\n    at ${typed} (/x/y.js:1:2)`, { cause }),
    {
      code: 'P2002',
    },
  );
}

// One request that ends with this status.
function answer(
  log: ReturnType<typeof errorLog>,
  status: number,
  error?: unknown,
) {
  const response = Object.assign(new EventEmitter(), {
    statusCode: status,
    setHeader: vi.fn(),
    writeHead: vi.fn(),
  });
  const request = {
    method: 'GET',
    originalUrl: '/api/v2/shared/AbC123?q=ama',
  };
  log(request as Request, response as unknown as Response, () => {
    if (error) noteError(error);
  });
  response.writeHead(status);
  response.emit('close');
  return response.setHeader.mock.calls;
}
const settled = () => new Promise((resolve) => setImmediate(resolve));

it('gives numbers that can be read out', () => {
  for (let i = 0; i < 100; i++)
    expect(errorNumber()).toMatch(/^\d{3}-\d{3}-\d{3}$/);
});

it('names the kind and place of an error, never its message', () => {
  const error = failing();
  expect(errorKind(error)).toBe('Error P2002 < TypeError 23505');
  expect(errorKind(typed)).toBe('string');
  expect(errorKind(undefined)).toBe('');
  const places = errorPlaces(error);
  expect(places[0]).toContain('failing');
  expect(places[0]).toContain('errors.spec.ts');
  expect(places.join()).not.toMatch(/ama|y\.js/);
  // A message changed later can't be told from the stack: keep nothing.
  error.message = 'other';
  expect(errorPlaces(error)).toEqual([]);
});

it('writes the pattern of a route, not the address', () => {
  const route = (originalUrl: string, path?: string) =>
    routeOf({ originalUrl, route: path && { path } } as unknown as Request);
  expect(route('/api/v2/shared/AbC', '/api/v2/shared/:token')).toBe(
    '/api/v2/shared/:token',
  );
  expect(route('/api/auth/sign-in/email?x=ama@example.com')).toBe(
    '/api/auth/sign-in/email',
  );
  expect(route('/api/auth/reset/Ab3dE/ama@example.com')).toBe(
    '/api/auth/reset/:value/:value',
  );
});

it('keeps failures and leaves everything else', async () => {
  const lines: string[] = [];
  const create = vi.fn().mockResolvedValue({});
  const deleteMany = vi.fn().mockResolvedValue({});
  const log = errorLog({ errorLog: { create, deleteMany } } as never, (line) =>
    lines.push(line),
  );
  answer(log, 200);
  expect(answer(log, 404, failing())).toEqual([]);
  expect(lines).toEqual([]);
  const [[name, number]] = answer(log, 500, failing());
  expect(name).toBe('X-Error-Number');
  await settled();
  expect(create).toHaveBeenCalledTimes(1);
  expect(deleteMany).toHaveBeenCalledTimes(1);
  expect(lines.join()).toContain('Error P2002');
  expect(create.mock.calls[0]).toMatchObject([{ data: { number } }]);
  expect(lines.join() + JSON.stringify(create.mock.calls)).not.toMatch(
    /ama|AbC/,
  );

  // A fault that repeats fills the log, not the database.
  for (let i = 0; i < 100; i++) answer(log, 500);
  await settled();
  expect(lines).toHaveLength(101);
  expect(create).toHaveBeenCalledTimes(30);
});

it('still has the number when the database is the fault', async () => {
  const lines: string[] = [];
  const create = vi.fn().mockRejectedValue(failing());
  const log = errorLog({ errorLog: { create } } as never, (line) =>
    lines.push(line),
  );
  answer(log, 503);
  await settled();
  const [first, second] = lines.map(
    (line) => JSON.parse(line) as Record<string, unknown>,
  );
  expect(second).toMatchObject({
    event: 'error-not-saved',
    number: first.number,
  });
  expect(lines.join()).not.toContain('ama');
});

it('cuts what the sign-in library would write', () => {
  const write = vi.spyOn(console, 'error').mockImplementation(() => {});
  safeLog('error', typed, failing());
  safeLog('error', 'Failed to create session');
  safeLog('error', failing());
  const lines = write.mock.calls.map(([line]) => String(line));
  write.mockRestore();
  expect(lines[1]).toBe('[Better Auth] error: Failed to create session');
  expect(lines.join()).not.toContain('ama');
});
