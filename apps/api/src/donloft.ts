// Tool Tracker's file storage in DonLoft. DonLoft knows this app, never its
// users, so callers check a person's rights first. It follows DonLoft's
// docs/31-apps.md and docs/examples/donloft-app.mjs.
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
  randomUUID,
} from 'node:crypto';

import { calculateJwkThumbprint, SignJWT } from 'jose';

export type DonLoftConfig = {
  url: string;
  // AccessLobby's sign-in address, where the app gets its tokens.
  issuer: string;
  appId: string;
  key: KeyObject;
};

export type StoredFile = { fileId: string; versionId: string };
type Upload = {
  id: string;
  stage: string;
  fileId: string;
  versionId: string | null;
  partSize: number;
  partCount: number;
  parts: { index: number; sha256: string }[];
};

export class DonLoftError extends Error {
  constructor(
    readonly status: number,
    // A fixed code that is safe to log.
    readonly code: string,
  ) {
    super(`DonLoft answered ${status} ${code}`);
  }
}

// File storage is off until all four settings are there. The key is base64
// PKCS#8, on one line so that it fits in an .env file.
export function donloftConfig(env = process.env): DonLoftConfig | undefined {
  const {
    DONLOFT_URL: url,
    DONLOFT_ISSUER: issuer,
    DONLOFT_APP_ID: appId,
    DONLOFT_PRIVATE_KEY: key,
  } = env;
  if (!url || !issuer || !appId || !key) return undefined;
  return {
    url: url.replace(/\/+$/u, ''),
    issuer,
    appId,
    key: createPrivateKey({
      key: Buffer.from(key, 'base64'),
      format: 'der',
      type: 'pkcs8',
    }),
  };
}

export const sha256 = (data: Uint8Array) =>
  createHash('sha256').update(data).digest('hex');

const ANSWER_WITHIN = 30_000;
// Upload stages that a repeat can still finish.
const UNFINISHED = ['created', 'uploading', 'verifying', 'scanning'];
const seconds = () => Math.floor(Date.now() / 1000);

export class DonLoft {
  private endpoint?: string;
  private token?: { value: string; until: number };
  private home?: string;

  constructor(private readonly config: DonLoftConfig) {}

  // A signed note that proves this is the app, exchanged for a short token.
  private async signIn() {
    const { issuer, appId, key } = this.config;
    if (!this.endpoint) {
      const response = await fetch(
        `${issuer}/.well-known/openid-configuration`,
        { signal: AbortSignal.timeout(ANSWER_WITHIN) },
      );
      if (!response.ok) throw new DonLoftError(503, 'sign_in_unavailable');
      const found = (await response.json()) as { token_endpoint?: string };
      if (!found.token_endpoint)
        throw new DonLoftError(503, 'sign_in_unavailable');
      this.endpoint = found.token_endpoint;
    }
    const clientId = `machine-${appId}`;
    const proof = await new SignJWT()
      .setProtectedHeader({
        alg: key.asymmetricKeyType === 'ec' ? 'ES256' : 'RS256',
        typ: 'JWT',
        // The key's own fingerprint, which AccessLobby uses to name it.
        kid: await calculateJwkThumbprint(createPublicKey(key)),
      })
      .setIssuer(clientId)
      .setSubject(clientId)
      .setAudience(issuer)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime(seconds() + 60)
      .sign(key);
    const response = await fetch(this.endpoint, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_assertion_type:
          'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: proof,
      }),
      signal: AbortSignal.timeout(ANSWER_WITHIN),
    });
    if (!response.ok)
      throw new DonLoftError(
        response.status >= 500 ? 503 : 401,
        response.status >= 500 ? 'sign_in_unavailable' : 'sign_in_refused',
      );
    const body = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    this.token = {
      value: body.access_token,
      until: Date.now() + (body.expires_in - 30) * 1000,
    };
    return this.token.value;
  }

  private async call(
    method: string,
    path: string,
    init: {
      json?: unknown;
      bytes?: Uint8Array<ArrayBuffer>;
      headers?: Record<string, string>;
      signal?: AbortSignal;
    } = {},
  ) {
    const token =
      this.token && this.token.until > Date.now()
        ? this.token.value
        : await this.signIn();
    const response = await fetch(`${this.config.url}/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.json ? { 'content-type': 'application/json' } : {}),
        ...(init.bytes ? { 'content-type': 'application/octet-stream' } : {}),
        ...init.headers,
      },
      body: init.json ? JSON.stringify(init.json) : init.bytes,
      signal: init.signal ?? AbortSignal.timeout(ANSWER_WITHIN),
    });
    if (response.ok) return response;
    if (response.status === 401) this.token = undefined;
    const problem = (await response.json().catch(() => ({}))) as {
      code?: unknown;
    };
    throw new DonLoftError(
      response.status,
      typeof problem.code === 'string' && /^\w{1,64}$/u.test(problem.code)
        ? problem.code
        : 'error',
    );
  }

  private async scope() {
    if (!this.home) {
      const scopes = (await (await this.call('GET', '/scopes')).json()) as {
        id: string;
      }[];
      if (!scopes[0]) throw new DonLoftError(503, 'no_storage');
      this.home = scopes[0].id;
    }
    return `/scopes/${this.home}`;
  }

  // Starts an upload, or finds the one already started with the same key.
  private async upload(
    name: string,
    bytes: number,
    digest: string,
    once: string,
  ) {
    const scope = await this.scope();
    const started = (await (
      await this.call('POST', `${scope}/uploads`, {
        json: { name, parentId: null, bytes, sha256: digest },
        headers: { 'idempotency-key': once },
      })
    ).json()) as Upload;
    // A repeat gets the first answer again, so look at the upload now.
    const now = (await (
      await this.call('GET', `${scope}/uploads/${started.id}`)
    ).json()) as Upload;
    return { scope, now };
  }

  // Stores one file. Repeating it with the same name, bytes and `once`
  // stores nothing twice.
  async put(
    name: string,
    data: Uint8Array<ArrayBuffer>,
    once: string,
  ): Promise<StoredFile> {
    const digest = sha256(data);
    const { scope, now } = await this.upload(name, data.length, digest, once);
    if (now.stage === 'ready' && now.versionId)
      return { fileId: now.fileId, versionId: now.versionId };
    if (!UNFINISHED.includes(now.stage))
      throw new DonLoftError(409, 'upload_ended');
    const parts: { index: number; bytes: number; sha256: string }[] = [];
    for (let index = 1; index <= now.partCount; index++) {
      const part = data.subarray(
        (index - 1) * now.partSize,
        index * now.partSize,
      );
      const sha = sha256(part);
      if (!now.parts.some((p) => p.index === index && p.sha256 === sha))
        await this.call('PUT', `${scope}/uploads/${now.id}/parts/${index}`, {
          bytes: part,
          headers: { 'x-part-sha256': sha },
        });
      parts.push({ index, bytes: part.length, sha256: sha });
    }
    const done = (await (
      await this.call('POST', `${scope}/uploads/${now.id}/complete`, {
        json: { parts, sha256: digest },
      })
    ).json()) as Upload;
    if (!done.versionId) throw new DonLoftError(503, 'not_ready');
    return { fileId: done.fileId, versionId: done.versionId };
  }

  // Clears up an upload whose answer was lost: cancels it, or returns the
  // file it became.
  async settle(name: string, bytes: number, digest: string, once: string) {
    let found: Awaited<ReturnType<DonLoft['upload']>>;
    try {
      found = await this.upload(name, bytes, digest, once);
    } catch (error) {
      // Refused, so it never started.
      if (
        error instanceof DonLoftError &&
        [409, 413, 422].includes(error.status)
      )
        return undefined;
      throw error;
    }
    const { scope, now } = found;
    if (now.stage === 'ready') return now.fileId;
    if (['created', 'uploading'].includes(now.stage))
      await this.call('DELETE', `${scope}/uploads/${now.id}`);
    return undefined;
  }

  // One exact version, as a response to stream on.
  async get(file: StoredFile, signal?: AbortSignal) {
    return this.call(
      'GET',
      `${await this.scope()}/items/${file.fileId}/versions/${file.versionId}/content`,
      { signal },
    );
  }

  // Moves a file to DonLoft's Trash, which deletes it for good after 30 days.
  // A file that is already gone is fine.
  async remove(fileId: string) {
    const item = `${await this.scope()}/items/${fileId}`;
    try {
      const { revision } = (await (await this.call('GET', item)).json()) as {
        revision: number;
      };
      await this.call('POST', `${item}/trash`, {
        headers: {
          'if-match': `"${revision}"`,
          'idempotency-key': randomUUID(),
        },
      });
    } catch (error) {
      if (!(error instanceof DonLoftError && error.status === 404)) throw error;
    }
  }
}
