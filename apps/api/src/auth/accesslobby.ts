// The AccessLobby protocol: OpenID Connect with PKCE, then AccessLobby's own
// API for the person, their entry and the session receipt. It keeps no state
// of its own beyond the issuer's published settings. See
// docs/identity/ACCESSLOBBY-SIGN-IN-PLAN.md.
import { createHash, randomBytes } from 'node:crypto';

import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

export type AccessLobbyConfig = {
  issuer: string;
  api: string;
  // The AccessLobby website, where people verify their email.
  web: string;
  clientId: string;
  clientSecret?: string;
  // Ask for the 15-minute receipts even where 12-hour ones are offered.
  shortReceipts: boolean;
  // Tool Tracker's own address, as registered with AccessLobby.
  origin: string;
};

// What went wrong, in the terms the welcome page explains.
export type Refusal =
  | 'denied'
  | 'suspended'
  | 'closed'
  | 'unverified'
  | 'ended'
  | 'expired'
  | 'cancelled'
  | 'busy'
  | 'unavailable'
  | 'setup'
  | 'account-exists'
  | 'linked-elsewhere';

export class AccessLobbyError extends Error {
  constructor(
    readonly kind: Refusal,
    // A fixed code that is safe to log.
    readonly code: string,
    readonly requestId?: string,
  ) {
    super(`AccessLobby ${kind}: ${code}`);
  }
}

export type Flow = {
  state: string;
  nonce: string;
  verifier: string;
  startedAt: number;
  // The signed-in session that asked to connect its account.
  connect?: string;
  // AccessLobby was told to ask for the password again.
  again?: boolean;
};

export type Receipt = {
  receipt: string;
  receiptExpiresAt: Date;
  // Receipts that follow the AccessLobby sign-in for hours need no renewal.
  long: boolean;
};

export type Arrival = Receipt & {
  subject: string;
  personId: string;
  email: string;
  name: string;
  refreshToken?: string;
};

const HOUR = 3_600_000;
const REFUSALS: Record<string, Refusal> = {
  application_entry_denied: 'denied',
  application_signup_closed: 'closed',
  application_unavailable: 'setup',
  identity_suspended: 'suspended',
  invalid_peer_session: 'denied',
  session_ended: 'ended',
  session_receipt_limit: 'busy',
  request_budget_exceeded: 'busy',
};

const secret = () => randomBytes(32).toString('base64url');
type Json = Record<string, unknown>;
const text = (value: unknown) =>
  typeof value === 'string' && value ? value : undefined;

function address(name: string, value: string | undefined) {
  if (!value) throw new Error(`${name} is required with ACCESSLOBBY_CLIENT_ID`);
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw new Error(`${name} must be an https address`);
  return value.replace(/\/$/, '');
}

// AccessLobby sign-in is on when ACCESSLOBBY_CLIENT_ID is set.
export function accessLobbyConfig(
  env: NodeJS.ProcessEnv,
  origin: string,
): AccessLobbyConfig | undefined {
  if (!env.ACCESSLOBBY_CLIENT_ID) return undefined;
  return {
    clientId: env.ACCESSLOBBY_CLIENT_ID,
    clientSecret: env.ACCESSLOBBY_CLIENT_SECRET || undefined,
    shortReceipts: env.ACCESSLOBBY_SHORT_RECEIPTS === 'on',
    issuer: address('ACCESSLOBBY_ISSUER', env.ACCESSLOBBY_ISSUER),
    api: address('ACCESSLOBBY_API', env.ACCESSLOBBY_API),
    web: address('ACCESSLOBBY_WEB', env.ACCESSLOBBY_WEB),
    origin: new URL(origin).origin,
  };
}

export class AccessLobby {
  private discovered?: {
    until: number;
    authorize: string;
    token: string;
    logout: string;
    keys: ReturnType<typeof createRemoteJWKSet>;
  };

  constructor(readonly config: AccessLobbyConfig) {}

  private get callback() {
    return `${this.config.origin}/api/auth/accesslobby/callback`;
  }

  private async issuer() {
    if (this.discovered && this.discovered.until > Date.now())
      return this.discovered;
    const { issuer } = this.config;
    let found: Json;
    try {
      const response = await fetch(
        `${issuer}/.well-known/openid-configuration`,
        { redirect: 'error', signal: AbortSignal.timeout(5000) },
      );
      if (!response.ok) throw new Error('refused');
      found = (await response.json()) as Json;
    } catch {
      throw new AccessLobbyError('unavailable', 'issuer_unavailable');
    }
    const endpoint = (name: string) => {
      const value = text(found[name]);
      if (!value || new URL(value).origin !== new URL(issuer).origin)
        throw new AccessLobbyError('setup', 'issuer_mismatch');
      return value;
    };
    if (found.issuer !== issuer)
      throw new AccessLobbyError('setup', 'issuer_mismatch');
    this.discovered = {
      until: Date.now() + 5 * 60_000,
      authorize: endpoint('authorization_endpoint'),
      token: endpoint('token_endpoint'),
      logout: endpoint('end_session_endpoint'),
      keys: createRemoteJWKSet(new URL(endpoint('jwks_uri'))),
    };
    return this.discovered;
  }

  // Where to send the person, and what to remember until they return.
  async start(options: {
    create?: boolean;
    again?: boolean;
    connect?: string;
  }) {
    const { authorize } = await this.issuer();
    const flow: Flow = {
      state: secret(),
      nonce: secret(),
      verifier: secret(),
      startedAt: Date.now(),
      connect: options.connect,
      again: options.again,
    };
    const url = new URL(authorize);
    const query = {
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: this.callback,
      scope: 'openid profile email',
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: createHash('sha256')
        .update(flow.verifier)
        .digest('base64url'),
      code_challenge_method: 'S256',
      // Connecting an account needs a fresh sign-in, not an old session.
      ...(options.connect
        ? { prompt: 'login', max_age: '0' }
        : options.again
          ? { prompt: 'login' }
          : options.create
            ? { prompt: 'create' }
            : {}),
    };
    for (const [name, value] of Object.entries(query))
      url.searchParams.set(name, value);
    return { url: url.href, flow };
  }

  // Checks everything AccessLobby sent back. Nothing is saved here.
  async finish(query: URLSearchParams, flow: Flow | undefined) {
    const one = (name: string) =>
      query.getAll(name).length === 1 ? query.get(name) : null;
    if (!flow || one('state') !== flow.state)
      throw new AccessLobbyError('expired', 'state_mismatch');
    if (query.has('error'))
      throw new AccessLobbyError(
        ['temporarily_unavailable', 'server_error'].includes(one('error') ?? '')
          ? 'unavailable'
          : 'cancelled',
        'authorization_refused',
      );
    const code = one('code');
    if (!code || (query.has('iss') && one('iss') !== this.config.issuer))
      throw new AccessLobbyError('expired', 'callback_malformed');
    const tokens = await this.exchange({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.callback,
      code_verifier: flow.verifier,
    });
    const id = await this.verify(tokens.id_token, this.config.clientId);
    const access = await this.verify(tokens.access_token, 'accesslobby-api');
    if (
      id.nonce !== flow.nonce ||
      (id.azp !== undefined && id.azp !== this.config.clientId) ||
      access.azp !== this.config.clientId ||
      access.sub !== id.sub ||
      !id.sid ||
      access.sid !== id.sid
    )
      throw new AccessLobbyError('expired', 'token_mismatch');
    if (flow.connect && !(Number(id.auth_time) * 1000 >= flow.startedAt - 5000))
      throw new AccessLobbyError('expired', 'sign_in_not_fresh');
    const email = text(id.email)?.toLowerCase();
    if (!email || id.email_verified !== true)
      throw new AccessLobbyError('unverified', 'email_unverified');

    // Entry first: someone who may not enter leaves no account behind.
    const accessToken = tokens.access_token as string;
    const entry = await this.ask('/v1/application-entry', {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (entry.clientId !== this.config.clientId || entry.admitted !== true)
      throw new AccessLobbyError('unavailable', 'entry_malformed');
    const { personId, ...receipt } = await this.identify(accessToken);
    return {
      ...receipt,
      subject: id.sub as string,
      personId,
      email,
      name: (text(id.name) ?? email.split('@')[0]).slice(0, 120),
      refreshToken: text(tokens.refresh_token),
    } satisfies Arrival;
  }

  // A new receipt for the same person. Each renewal token works once, so the
  // caller gives it up before calling and keeps the one that comes back.
  async renew(
    refreshToken: string,
    subject: string,
    keep: (next: string) => Promise<void>,
  ): Promise<Receipt> {
    const tokens = await this.exchange({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    const access = await this.verify(tokens.access_token, 'accesslobby-api');
    if (access.azp !== this.config.clientId || access.sub !== subject)
      throw new AccessLobbyError('ended', 'token_mismatch');
    const next = text(tokens.refresh_token);
    if (next) await keep(next);
    return this.identify(tokens.access_token as string);
  }

  // Whether the AccessLobby sign-in behind a receipt is still good.
  async active(receipt: string): Promise<boolean> {
    try {
      const reply = await this.ask('/v1/peer-sessions/status', {
        method: 'POST',
        headers: this.receiptHeaders(receipt),
      });
      if (typeof reply.active !== 'boolean')
        throw new AccessLobbyError('unavailable', 'status_malformed');
      return reply.active;
    } catch (error) {
      if (
        error instanceof AccessLobbyError &&
        error.code === 'invalid_peer_session'
      )
        return false;
      throw error;
    }
  }

  // Ends the sign-in for every connected app in this browser.
  async end(receipt: string) {
    await this.ask('/v1/peer-sessions/end', {
      method: 'POST',
      headers: this.receiptHeaders(receipt),
    });
  }

  // Throws when the sign-in service can't be reached.
  async reach() {
    await this.issuer();
  }

  async logoutUrl() {
    const url = new URL((await this.issuer()).logout);
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('post_logout_redirect_uri', `${this.config.origin}/`);
    return url.href;
  }

  private receiptHeaders(receipt: string) {
    return {
      authorization: `PeerSession ${receipt}`,
      'x-accesslobby-client-id': this.config.clientId,
    };
  }

  private async exchange(grant: Record<string, string>): Promise<Json> {
    const { token } = await this.issuer();
    const { clientId, clientSecret } = this.config;
    let response: Response;
    let body: Json;
    try {
      response = await fetch(token, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: clientSecret
          ? {
              authorization: `Basic ${Buffer.from(
                `${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`,
              ).toString('base64')}`,
            }
          : {},
        body: new URLSearchParams({ ...grant, client_id: clientId }),
      });
      body = (await response.json()) as Json;
    } catch {
      throw new AccessLobbyError('unavailable', 'token_unavailable');
    }
    if (response.ok) return body;
    if (response.status >= 500)
      throw new AccessLobbyError('unavailable', 'token_unavailable');
    if (body.error === 'invalid_grant')
      throw new AccessLobbyError('expired', 'code_refused');
    throw new AccessLobbyError('setup', 'client_refused');
  }

  private async verify(token: unknown, audience: string) {
    const { keys } = await this.issuer();
    try {
      const { payload } = await jwtVerify(String(token), keys, {
        issuer: this.config.issuer,
        audience,
        algorithms: ['RS256'],
        clockTolerance: 5,
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      if (Number(payload.iat) * 1000 > Date.now() + 5000)
        throw new AccessLobbyError('expired', 'token_from_future');
      return payload;
    } catch (error) {
      if (error instanceof AccessLobbyError) throw error;
      // Keys that can't be fetched are an outage; a bad token is a refusal.
      if (
        error instanceof errors.JWKSTimeout ||
        !(error instanceof errors.JOSEError) ||
        error.code === 'ERR_JOSE_GENERIC'
      )
        throw new AccessLobbyError('unavailable', 'keys_unavailable');
      throw new AccessLobbyError('expired', 'token_invalid');
    }
  }

  // The lasting person ID and a session receipt: the longest kind on
  // offer, unless the settings ask for short ones.
  private async identify(
    accessToken: string,
  ): Promise<Receipt & { personId: string }> {
    const offer = await this.ask('/v1/consumer-capabilities', {});
    const long =
      !this.config.shortReceipts &&
      Array.isArray(offer.peerSessionVersions) &&
      offer.peerSessionVersions.includes('accesslobby.peer-session.v0.2');
    const me = await this.ask('/v1/me', {
      headers: {
        authorization: `Bearer ${accessToken}`,
        'x-accesslobby-session-receipt': long ? '2' : '1',
      },
    });
    const person = (me.person ?? {}) as Json;
    const peer = (me.peerSession ?? {}) as Json;
    const expires = Number(peer.expiresAt) * 1000;
    const idle = Number(peer.idleExpiresAt) * 1000;
    const now = Date.now();
    if (
      me.contract !== 'accesslobby.identity.v0.1' ||
      person.status !== 'active' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(person.id)) ||
      peer.contract !== `accesslobby.peer-session.v0.${long ? 2 : 1}` ||
      !/^[A-Za-z0-9_-]{43}$/.test(String(peer.receipt)) ||
      !(expires > now && expires <= now + (long ? 12 : 1) * HOUR + 60_000) ||
      (long && !(idle <= expires && idle <= now + 2 * HOUR + 60_000))
    )
      throw new AccessLobbyError('unavailable', 'identity_malformed');
    return {
      personId: String(person.id).toLowerCase(),
      receipt: String(peer.receipt),
      receiptExpiresAt: new Date(expires),
      long,
    };
  }

  private async ask(path: string, init: RequestInit): Promise<Json> {
    let response: Response;
    let body: Json;
    try {
      response = await fetch(this.config.api + path, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      });
      body = (await response.json()) as Json;
    } catch {
      throw new AccessLobbyError('unavailable', 'api_unavailable');
    }
    if (response.status === 200) return body;
    const code = /^[a-z_]{1,64}$/.test(String(body.error))
      ? String(body.error)
      : 'unexpected_reply';
    const requestId = /^[\w-]{1,80}$/.test(String(body.requestId))
      ? String(body.requestId)
      : undefined;
    throw new AccessLobbyError(
      response.status >= 500
        ? 'unavailable'
        : (REFUSALS[code] ?? (response.status === 429 ? 'busy' : 'setup')),
      code,
      requestId,
    );
  }
}
