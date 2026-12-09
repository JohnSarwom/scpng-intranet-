import { describe, expect, it, vi } from 'vitest';
import { GEMINI_LITE_MODEL } from '../../src/config/geminiModels';
import { AI_FEATURES, MAX_REQUEST_BYTES } from './requestRules';
import { createAiGateway, readGatewayEnv, type GatewayDeps, type GatewayLogEntry } from './aiGateway';
import { TokenError } from './microsoftToken';

const ENV = { geminiApiKey: 'server-key', tenantId: 'tenant', audiences: ['api://client'], requiredScope: 'AI.Access' };
const ANSWER = { candidates: [{ content: { parts: [{ text: 'Fixed sentence.' }] } }] };

const setup = (overrides: Partial<GatewayDeps> = {}, statuses: number[] = [200]) => {
  const queue = [...statuses];
  const fetchImpl = vi.fn(async () => {
    const status = queue.shift() ?? 200;
    return new Response(JSON.stringify(status === 200 ? ANSWER : { error: { message: 'Upstream says no' } }), { status });
  });
  const logs: GatewayLogEntry[] = [];
  const handle = createAiGateway({
    env: ENV,
    verifyToken: async token => {
      if (token !== 'good-token') throw new TokenError('Your Microsoft sign-in could not be verified. Sign in again and retry.');
      return { userId: 'oid-123', tenantId: 'tenant' };
    },
    fetchImpl: fetchImpl as unknown as typeof fetch,
    wait: async () => undefined,
    log: entry => logs.push(entry),
    ...overrides,
  });
  return { handle, fetchImpl, logs };
};

const post = (body: unknown, token = 'good-token', headers: Record<string, string> = {}) =>
  new Request('https://intranet.example/api/ai', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const get = (token = 'good-token') =>
  new Request('https://intranet.example/api/ai?feature=writing', { headers: { Authorization: `Bearer ${token}` } });

const writing = { feature: 'writing', body: { contents: [{ role: 'user', parts: [{ text: 'secret staff text' }] }] } };

describe('readGatewayEnv', () => {
  it('reads server-only settings and defaults the scope', () => {
    expect(
      readGatewayEnv({ GEMINI_API_KEY: ' k ', AI_ALLOWED_TENANT_ID: 't', AI_TOKEN_AUDIENCE: 'api://a, b ,' }),
    ).toEqual({ geminiApiKey: 'k', tenantId: 't', audiences: ['api://a', 'b'], requiredScope: 'AI.Access' });
  });
});

describe('AI gateway', () => {
  it('says it is not set up when the sign-in settings are missing', async () => {
    const { handle } = setup({ env: { ...ENV, tenantId: '' }, verifyToken: undefined });
    const response = await handle(get());
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('not-configured');
  });

  it('requires a Microsoft sign-in token', async () => {
    const { handle } = setup();
    const response = await handle(new Request('https://intranet.example/api/ai'));
    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe('unauthenticated');
  });

  it('refuses a token that does not verify, with the reason', async () => {
    const { handle, fetchImpl } = setup();
    const response = await handle(post(writing, 'bad-token'));
    expect(response.status).toBe(401);
    expect((await response.json()).error.message).toContain('could not be verified');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reports what it offers on GET, in the shape the browser client expects', async () => {
    const { handle } = setup();
    const response = await handle(get());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ configured: true, features: [...AI_FEATURES], providers: ['gemini'] });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('reports not configured on GET when the server has no Gemini key', async () => {
    const { handle } = setup({ env: { ...ENV, geminiApiKey: '' } });
    expect(await (await handle(get())).json()).toEqual({ configured: false, features: [], providers: [] });
  });

  it('passes the answer through with route headers, and logs no text', async () => {
    const { handle, fetchImpl, logs } = setup();
    const response = await handle(post(writing));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(ANSWER);
    expect(response.headers.get('X-AI-Provider')).toBe('gemini');
    expect(response.headers.get('X-AI-Model')).toBe(GEMINI_LITE_MODEL);
    expect(response.headers.get('X-AI-Fallback')).toBe('false');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(logs).toEqual([expect.objectContaining({ event: 'ai_request', user: 'oid-123', feature: 'writing', model: GEMINI_LITE_MODEL, status: 200 })]);
    expect(JSON.stringify(logs)).not.toContain('secret staff text');
  });

  it('flags a fallback model in the headers', async () => {
    const { handle } = setup({}, [503, 503, 503, 200]);
    const response = await handle(post(writing));
    expect(response.status).toBe(200);
    expect(response.headers.get('X-AI-Fallback')).toBe('true');
  });

  it.each([
    [403, 503, 'provider-credentials'],
    [429, 429, 'rate-limit'],
    [500, 503, 'unavailable'],
    [404, 503, 'model-unavailable'],
    [400, 400, 'provider-rejected-request'],
  ])('turns a Google %i into %i %s', async (upstream, status, code) => {
    const { handle } = setup({}, Array(6).fill(upstream));
    const response = await handle(post(writing));
    expect(response.status).toBe(status);
    const data = await response.json();
    expect(data.error.code).toBe(code);
    expect(JSON.stringify(data)).not.toContain('server-key');
  });

  it('refuses bad requests before calling Google', async () => {
    const { handle, fetchImpl } = setup();
    expect((await handle(post('{not json'))).status).toBe(400);
    expect((await handle(post({ feature: 'payroll', body: writing.body }))).status).toBe(400);
    expect((await handle(post(writing, 'good-token', { 'Content-Length': String(MAX_REQUEST_BYTES + 1) }))).status).toBe(413);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses POST when the server has no Gemini key', async () => {
    const { handle } = setup({ env: { ...ENV, geminiApiKey: '' } });
    const response = await handle(post(writing));
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('not-configured');
  });

  it('answers 502 when Google cannot be reached', async () => {
    const { handle, logs } = setup({ fetchImpl: (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch });
    const response = await handle(post(writing));
    expect(response.status).toBe(502);
    expect(logs[0].status).toBe(502);
  });

  it('allows only GET and POST', async () => {
    const { handle } = setup();
    const response = await handle(new Request('https://intranet.example/api/ai', { method: 'DELETE' }));
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, POST');
  });
});
