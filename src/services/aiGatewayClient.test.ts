import { describe, expect, it, vi } from 'vitest';
import { AI_FEATURES as SERVER_FEATURES } from '../../api/_lib/requestRules';
import { readAiGatewayConfig } from '@/config/aiConnection';
import { AiSignInError } from './aiGatewayAuth';
import {
  AI_FEATURES,
  fetchAiGatewayStatus,
  requestAiGateway,
  resolveGatewayUrl,
  type AiGatewayDeps,
} from './aiGatewayClient';
import { readAiErrorMessage, requestAiContent } from './aiClient';

const ORIGIN = 'https://www.scpngintranet.com';
const body = { contents: [{ role: 'user', parts: [{ text: 'Hello' }] }] };
const answer = { candidates: [{ content: { parts: [{ text: 'Hi' }] } }] };

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const deps = (fetchImpl: typeof fetch, extra: Partial<AiGatewayDeps> = {}): AiGatewayDeps => ({
  endpoint: '/api/ai',
  origin: ORIGIN,
  getToken: vi.fn(async () => 'token-123'),
  fetchImpl,
  ...extra,
});

describe('AI gateway switch', () => {
  it('is on only when both the address and the scope are set', () => {
    expect(readAiGatewayConfig({}).enabled).toBe(false);
    expect(readAiGatewayConfig({ VITE_AI_GATEWAY_URL: '/api/ai' }).enabled).toBe(false);
    expect(readAiGatewayConfig({ VITE_AI_GATEWAY_SCOPE: 'api://x/AI.Access' }).enabled).toBe(false);
    expect(readAiGatewayConfig({ VITE_AI_GATEWAY_URL: ' /api/ai ', VITE_AI_GATEWAY_SCOPE: 'api://x/AI.Access' })).toEqual({
      url: '/api/ai',
      scope: 'api://x/AI.Access',
      enabled: true,
    });
  });

  it('names the same features as the server', () => {
    expect([...AI_FEATURES]).toEqual([...SERVER_FEATURES]);
  });
});

describe('resolveGatewayUrl', () => {
  it('resolves a relative address against the page and refuses plain HTTP elsewhere', () => {
    expect(resolveGatewayUrl('/api/ai', ORIGIN).toString()).toBe(`${ORIGIN}/api/ai`);
    expect(resolveGatewayUrl('http://localhost:3000/api/ai').hostname).toBe('localhost');
    expect(() => resolveGatewayUrl('http://example.com/api/ai')).toThrow(/HTTPS/);
  });
});

describe('requestAiGateway', () => {
  it('sends the request with the sign-in token and returns the answer with its headers', async () => {
    const fetchImpl = vi.fn(async () => json(answer, 200, { 'X-AI-Model': 'gemini-x', 'X-AI-Fallback': 'false' }));
    const d = deps(fetchImpl as unknown as typeof fetch);

    const response = await requestAiGateway({ feature: 'writing', body, model: 'gemini-x', allowFallback: false }, d);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(answer);
    expect(response.headers.get('X-AI-Model')).toBe('gemini-x');
    expect(d.getToken).toHaveBeenCalledWith({ interactive: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/api/ai`);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token-123');
    expect(JSON.parse(init.body as string)).toEqual({ feature: 'writing', body, model: 'gemini-x', allowFallback: false });
  });

  it('passes the gateway’s own errors through unchanged', async () => {
    const error = { error: { code: 'rate-limit', message: 'AI is busy.' } };
    const response = await requestAiGateway({ feature: 'ai-hub', body }, deps((async () => json(error, 429)) as unknown as typeof fetch));
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(error);
  });

  it('turns a sign-in failure into a 401 without calling the gateway', async () => {
    const fetchImpl = vi.fn();
    const response = await requestAiGateway(
      { feature: 'ai-hub', body },
      deps(fetchImpl as unknown as typeof fetch, {
        getToken: async () => {
          throw new AiSignInError('Allow pop-ups and try again.', true);
        },
      }),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { code: 'sign-in-required', message: 'Allow pop-ups and try again.' } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('explains a non-JSON error page, a network failure and a timeout', async () => {
    const html = (async () => new Response('<html>FUNCTION_INVOCATION_TIMEOUT</html>', { status: 504 })) as unknown as typeof fetch;
    const page = await requestAiGateway({ feature: 'ai-hub', body }, deps(html));
    expect(page.status).toBe(504);
    expect((await page.json()).error.message).toMatch(/too long/);

    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const unreachable = await requestAiGateway({ feature: 'ai-hub', body }, deps(offline));
    expect(unreachable.status).toBe(502);
    expect((await unreachable.json()).error.code).toBe('unreachable');

    const hang = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as unknown as typeof fetch;
    const slow = await requestAiGateway({ feature: 'ai-hub', body }, deps(hang, { timeoutMs: 5 }));
    expect(slow.status).toBe(504);
    expect((await slow.json()).error.code).toBe('timeout');
  });

  it('throws AbortError when the person cancels', async () => {
    const hang = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as unknown as typeof fetch;
    const controller = new AbortController();
    const pending = requestAiGateway({ feature: 'ai-hub', body, signal: controller.signal }, deps(hang));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('fetchAiGatewayStatus', () => {
  it('reports ready, not set up and unavailable from the health check', async () => {
    const ready = await fetchAiGatewayStatus(deps((async () => json({ configured: true })) as unknown as typeof fetch));
    expect(ready.state).toBe('ready');

    const noKey = await fetchAiGatewayStatus(deps((async () => json({ configured: false })) as unknown as typeof fetch));
    expect(noKey.state).toBe('not-configured');

    const notSetUp = await fetchAiGatewayStatus(
      deps((async () => json({ error: { code: 'not-configured', message: 'Not set up yet.' } }, 503)) as unknown as typeof fetch),
    );
    expect(notSetUp).toEqual({ state: 'not-configured', message: 'Not set up yet.' });

    const refused = await fetchAiGatewayStatus(
      deps((async () => json({ error: { code: 'unauthenticated', message: 'Sign in again.' } }, 401)) as unknown as typeof fetch),
    );
    expect(refused).toEqual({ state: 'unavailable', message: 'Sign in again.' });
  });

  it('never shows a popup: consent needed is reported, not asked for', async () => {
    const getToken = vi.fn(async ({ interactive }: { interactive: boolean }) => {
      if (!interactive) throw new AiSignInError('Confirm access.', true);
      return 'token';
    });
    const fetchImpl = vi.fn();
    const status = await fetchAiGatewayStatus(deps(fetchImpl as unknown as typeof fetch, { getToken }));
    expect(status.state).toBe('needs-consent');
    expect(getToken).toHaveBeenCalledWith({ interactive: false });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('requestAiContent with the gateway off', () => {
  it('answers "not set up" without a key and never calls the gateway', async () => {
    const response = await requestAiContent({ feature: 'writing', apiKey: '  ', body }, false);
    expect(response.status).toBe(503);
    expect(await readAiErrorMessage(response)).toBe('AI is not set up yet. Ask the IT Unit.');
  });
});

describe('readAiErrorMessage', () => {
  it('shows gateway messages as they are and keeps the old form for Google errors', async () => {
    expect(await readAiErrorMessage(json({ error: { code: 'timeout', message: 'Took too long.' } }, 504))).toBe('Took too long.');
    expect(await readAiErrorMessage(json({ error: { code: 400, message: 'API key not valid.' } }, 400))).toBe(
      'Gemini API request failed: 400  - API key not valid.',
    );
  });
});
