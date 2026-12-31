
import { config } from 'dotenv';
import { resolve } from 'node:path';

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';

import { safeLog } from '../errors/index.js';
import { accessLobbyConfig } from './accesslobby.js';
import { accessLobby } from './accesslobby.plugin.js';

const environmentPaths = [
  resolve(process.cwd(), '../../.env'),
  resolve(process.cwd(), '.env'),
];

for (const environmentPath of environmentPaths) {
  config({
    path: environmentPath,
    quiet: true,
  });
}

const databaseUrl = process.env.DATABASE_URL;
const authSecret = process.env.BETTER_AUTH_SECRET;
const authUrl = process.env.BETTER_AUTH_URL;
const webOrigin = process.env.WEB_ORIGIN;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is required');
}

if (!authSecret || authSecret.length < 32) {
  throw new Error(
    'BETTER_AUTH_SECRET must contain at least 32 characters',
  );
}

if (!authUrl) {
  throw new Error('BETTER_AUTH_URL is required');
}

if (!webOrigin) {
  throw new Error('WEB_ORIGIN is required');
}

const lobby = accessLobbyConfig(process.env, webOrigin);
// Our own email and password sign-in stays on until PASSWORD_SIGN_IN is "off".
const passwords = process.env.PASSWORD_SIGN_IN !== 'off';

if (!passwords && !lobby) {
  throw new Error('PASSWORD_SIGN_IN can be off only with AccessLobby sign-in');
}

const adapter = new PrismaPg({
  connectionString: databaseUrl,
  max: 5,
});

const authPrisma = new PrismaClient({
  adapter,
});

export const auth = betterAuth({
  database: prismaAdapter(authPrisma, {
    provider: 'postgresql',
  }),

  baseURL: authUrl,

  basePath: '/api/auth',

  secret: authSecret,

  trustedOrigins: [webOrigin],

  logger: { log: safeLog },

  // Keep security behavior explicit, including subprocesses started by test runners.
  advanced: {
    disableOriginCheck: false,
    disableCSRFCheck: false,
  },

  emailAndPassword: {
    enabled: passwords,
  },

  // The limit counts each address, which a whole office can share, and its
  // count starts over only after ten quiet seconds. Every page asks these two
  // as it opens, so signed-in people were refused. The tracker's server counts
  // them for each person instead (apps/tracker/scripts/serve.mjs). Signing in
  // and signing up keep their own strict limits.
  rateLimit: {
    customRules: {
      '/get-session': false,
      '/accesslobby/options': false,
    },
  },

  plugins: [
    accessLobby({
      prisma: authPrisma,
      secret: authSecret,
      webOrigin,
      passwords,
      config: lobby,
    }),
  ],
});
