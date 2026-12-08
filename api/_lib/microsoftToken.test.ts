import { beforeAll, describe, expect, it } from 'vitest';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload, type KeyLike } from 'jose';
import { createMicrosoftTokenVerifier, readBearerToken, TokenError } from './microsoftToken';

const TENANT = '11111111-2222-3333-4444-555555555555';
const CLIENT_ID = '99999999-8888-7777-6666-555555555555';
const APP_ID_URI = `api://${CLIENT_ID}`;

let privateKey: KeyLike;
let otherPrivateKey: KeyLike;
let verify: ReturnType<typeof createMicrosoftTokenVerifier>;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  otherPrivateKey = other.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'RS256' };
  verify = createMicrosoftTokenVerifier({
    tenantId: TENANT,
    audiences: [APP_ID_URI, CLIENT_ID],
    requiredScope: 'AI.Access',
    keySet: createLocalJWKSet({ keys: [jwk] }),
  });
});

const sign = (
  claims: JWTPayload,
  { issuer = `https://login.microsoftonline.com/${TENANT}/v2.0`, audience = CLIENT_ID, expires = '10m', key = privateKey } = {},
) =>
  new SignJWT({ tid: TENANT, oid: 'user-object-id', scp: 'AI.Access', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(expires)
    .sign(key);

describe('readBearerToken', () => {
  it('reads the token from a Bearer header only', () => {
    expect(readBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(readBearerToken('bearer   abc')).toBe('abc');
    expect(readBearerToken('Basic abc')).toBeNull();
    expect(readBearerToken('Bearer')).toBeNull();
    expect(readBearerToken(null)).toBeNull();
  });
});

describe('Microsoft token check', () => {
  it('accepts a v2.0 token for the API with the AI scope', async () => {
    await expect(verify(await sign({}))).resolves.toEqual({ userId: 'user-object-id', tenantId: TENANT });
  });

  it('accepts a v1.0 token (the default for a new app registration)', async () => {
    const token = await sign({}, { issuer: `https://sts.windows.net/${TENANT}/`, audience: APP_ID_URI });
    await expect(verify(token)).resolves.toMatchObject({ userId: 'user-object-id' });
  });

  it('accepts the scope among several', async () => {
    await expect(verify(await sign({ scp: 'User.Read AI.Access' }))).resolves.toMatchObject({ tenantId: TENANT });
  });

  it.each([
    ['another tenant', { tid: '00000000-0000-0000-0000-000000000000' }, {}],
    ['another issuer', {}, { issuer: 'https://login.microsoftonline.com/00000000-0000-0000-0000-000000000000/v2.0' }],
    ['another audience (e.g. a Graph token)', {}, { audience: 'https://graph.microsoft.com' }],
    ['an expired token', {}, { expires: '-5m' }],
    ['a token signed with another key', {}, { key: undefined as unknown as KeyLike }],
  ])('refuses %s', async (_name, claims, options) => {
    const token = await sign(claims, { ...options, ...('key' in options ? { key: otherPrivateKey } : {}) });
    await expect(verify(token)).rejects.toBeInstanceOf(TokenError);
  });

  it('refuses a token without the AI scope', async () => {
    await expect(verify(await sign({ scp: 'User.Read' }))).rejects.toThrow('permission to use the AI service');
  });

  it('refuses an app-only token (roles, no signed-in person)', async () => {
    await expect(verify(await sign({ scp: undefined, roles: ['AI.Access'] }))).rejects.toBeInstanceOf(TokenError);
  });

  it('refuses something that is not a token', async () => {
    await expect(verify('not-a-token')).rejects.toBeInstanceOf(TokenError);
  });
});
