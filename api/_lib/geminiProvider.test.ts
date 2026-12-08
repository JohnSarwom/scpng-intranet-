import { describe, expect, it, vi } from 'vitest';
import { callGemini } from './geminiProvider';

const reply = (status: number) => new Response(JSON.stringify(status === 200 ? { candidates: [] } : { error: { message: 'x' } }), { status });

const run = (statuses: number[], fallbackModels = ['fallback-a', 'fallback-b']) => {
  const queue = [...statuses];
  const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => reply(queue.shift() ?? 500));
  const wait = vi.fn(async () => undefined);
  const result = callGemini({ apiKey: 'secret-key', body: { contents: [] }, model: 'first', fallbackModels, fetchImpl: fetchImpl as unknown as typeof fetch, wait });
  return { result, fetchImpl, wait };
};

const urls = (fetchImpl: ReturnType<typeof vi.fn>) => fetchImpl.mock.calls.map(call => String(call[0]));

describe('server call to Gemini', () => {
  it('sends the key in a header, never in the URL', async () => {
    const { result, fetchImpl } = run([200]);
    const { response, model, usedFallbackModel } = await result;
    expect(response.status).toBe(200);
    expect(model).toBe('first');
    expect(usedFallbackModel).toBe(false);
    expect(urls(fetchImpl)[0]).toBe('https://generativelanguage.googleapis.com/v1beta/models/first:generateContent');
    expect(urls(fetchImpl)[0]).not.toContain('secret-key');
    expect((fetchImpl.mock.calls[0][1] as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'secret-key' });
  });

  it('retries an overloaded model twice before moving on', async () => {
    const { result, fetchImpl, wait } = run([503, 503, 200]);
    expect((await result).model).toBe('first');
    expect(urls(fetchImpl)).toHaveLength(3);
    expect(wait.mock.calls.map(c => (c as unknown[])[0])).toEqual([1000, 2000]);
  });

  it('falls back to the next model when the first stays overloaded', async () => {
    const { result, fetchImpl } = run([503, 503, 503, 200]);
    const { model, usedFallbackModel } = await result;
    expect(model).toBe('fallback-a');
    expect(usedFallbackModel).toBe(true);
    expect(urls(fetchImpl)).toHaveLength(4);
  });

  it('moves straight to the next model when one is retired (404)', async () => {
    const { result, fetchImpl } = run([404, 200]);
    expect((await result).model).toBe('fallback-a');
    expect(urls(fetchImpl)).toHaveLength(2);
  });

  it('does not retry a rejected key or request', async () => {
    for (const status of [400, 401, 403]) {
      const { result, fetchImpl } = run([status, 200]);
      expect((await result).response.status).toBe(status);
      expect(urls(fetchImpl)).toHaveLength(1);
    }
  });

  it('returns the last failure when every model fails', async () => {
    const { result } = run([503, 503, 503, 503, 500]);
    const { response, model } = await result;
    expect(response.status).toBe(500);
    expect(model).toBe('fallback-b');
  });
});
