import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

/**
 * Checks the Microsoft (Entra ID) access token a browser sends to the AI gateway.
 *
 * The browser asks MSAL for a token for the intranet's own API scope
 * (api://<intranet client id>/AI.Access). The token is accepted only when:
 * - Microsoft signed it (checked against the tenant's published keys),
 * - it was issued by the SCPNG tenant, for this API (audience), and has not expired,
 * - it is a delegated (signed-in person) token that carries the AI scope.
 */

export interface MicrosoftTokenConfig {
  tenantId: string;
  /** Accepted audiences: the API's Application ID URI and/or its client id. */
  audiences: readonly string[];
  /** Delegated scope the token must carry, e.g. "AI.Access". */
  requiredScope: string;
  /** Tests pass a local key set instead of Microsoft's published keys. */
  keySet?: JWTVerifyGetKey;
}

export interface VerifiedCaller {
  /** Entra object id of the signed-in person (stable, not their name or email). */
  userId: string;
  tenantId: string;
}

export class TokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TokenError';
  }
}

const keySets = new Map<string, JWTVerifyGetKey>();

/** Microsoft's signing keys for the tenant, fetched once and cached by jose. */
const microsoftKeys = (tenantId: string): JWTVerifyGetKey => {
  let keys = keySets.get(tenantId);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));
    keySets.set(tenantId, keys);
  }
  return keys;
};

/** "Bearer abc" -> "abc"; anything else -> null. */
export const readBearerToken = (header: string | null | undefined): string | null => {
  const match = /^Bearer\s+(\S+)$/i.exec((header ?? '').trim());
  return match ? match[1] : null;
};

export const createMicrosoftTokenVerifier = (config: MicrosoftTokenConfig) => {
  const tenantId = config.tenantId.trim().toLowerCase();
  // v2.0 tokens use the first issuer; v1.0 tokens (the default for a new app registration) use the second.
  const issuers = [`https://login.microsoftonline.com/${tenantId}/v2.0`, `https://sts.windows.net/${tenantId}/`];

  return async (token: string): Promise<VerifiedCaller> => {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, config.keySet ?? microsoftKeys(tenantId), {
        algorithms: ['RS256'],
        audience: [...config.audiences],
        issuer: issuers,
        requiredClaims: ['exp', 'tid'],
        clockTolerance: 60,
      }));
    } catch {
      throw new TokenError('Your Microsoft sign-in could not be verified. Sign in again and retry.');
    }

    if (String(payload.tid).toLowerCase() !== tenantId) {
      throw new TokenError('This sign-in is not from the SCPNG organisation.');
    }

    const scopes = typeof payload.scp === 'string' ? payload.scp.split(' ') : [];
    if (!scopes.includes(config.requiredScope)) {
      throw new TokenError('Your sign-in does not include permission to use the AI service.');
    }

    const userId = typeof payload.oid === 'string' && payload.oid ? payload.oid : typeof payload.sub === 'string' ? payload.sub : '';
    if (!userId) throw new TokenError('Your Microsoft sign-in could not be verified. Sign in again and retry.');

    return { userId, tenantId };
  };
};
