/**
 * Browser side of the AI gateway (/api/ai, see docs/modules/ai-gateway.md).
 *
 * Sends a Gemini generateContent body with the person's Microsoft token and returns
 * a fetch Response, so callers keep their `response.ok` / `response.json()` handling.
 * Every failure (sign-in, timeout, network, unreadable answer) also comes back as a
 * Response in the gateway's error shape `{ error: { code, message } }`, with a
 * message staff can act on. Only a cancel by the person throws (AbortError).
 *
 * The request shape matches PR #23's aiGatewayClient so that branch can use the
 * same server.
 */

import { AI_GATEWAY_URL } from '@/config/aiConnection';
import { AiSignInError, type AiTokenGetter } from './aiGatewayAuth';

/** Must match AI_FEATURES in api/_lib/requestRules.ts (a test checks this). */
export const AI_FEATURES = ['ai-hub', 'strategy', 'division', 'regulatory', 'analytics', 'writing'] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

/**
 * A little longer than the server's own 280 s limit, so its plain answer arrives first,
 * and under Vercel's 300 s limit for the function.
 */
export const AI_GATEWAY_TIMEOUT_MS = 290_000;

const FORWARDED_HEADERS = ['X-AI-Provider', 'X-AI-Model', 'X-AI-Fallback'];

/** A Response in the gateway's error shape, so every failure is handled the same way. */
export const aiErrorResponse = (status: number, code: string, message: string): Response =>
  new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const abortError = () => new DOMException('The request was aborted.', 'AbortError');

/** Relative settings such as "/api/ai" resolve against the page. HTTPS only, except on this computer. */
export const resolveGatewayUrl = (endpoint: string, origin?: string): URL => {
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
  const url = new URL(endpoint, base);
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !local) throw new Error('The secure AI service must be reached over HTTPS.');
  return url;
};

const messageForStatus = (status: number): string => {
  if (status === 504 || status === 408) return 'The AI service took too long to answer. Try a shorter question.';
  if (status === 413) return 'This request is too large for the AI service.';
  if (status === 401 || status === 403) return 'The AI service could not check your sign-in. Reload the page and try again.';
  return `The secure AI service answered with an error (HTTP ${status}).`;
};

export interface AiGatewayDeps {
  getToken: AiTokenGetter;
  /** Defaults to VITE_AI_GATEWAY_URL. */
  endpoint?: string;
  /** Defaults to the page's own address; tests pass one. */
  origin?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

interface SendOptions {
  method: 'GET' | 'POST';
  token: string;
  payload?: string;
  signal?: AbortSignal;
}

const send = async (url: URL, { method, token, payload, signal }: SendOptions, deps: AiGatewayDeps): Promise<Response> => {
  // A cancel while the token was being fetched has already fired its event.
  if (signal?.aborted) throw abortError();
  const fetchImpl = deps.fetchImpl ?? fetch;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, deps.timeoutMs ?? AI_GATEWAY_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url.toString(), {
      method,
      credentials: 'omit',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, ...(payload && { 'Content-Type': 'application/json' }) },
      body: payload,
      signal: controller.signal,
    });
    // Read the whole answer under the same deadline.
    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      // Vercel's own error pages (time limit, size limit) are not JSON.
      return response.ok
        ? aiErrorResponse(502, 'invalid-response', 'The AI service sent an answer the intranet could not read.')
        : aiErrorResponse(response.status, 'gateway-error', messageForStatus(response.status));
    }
    const headers = new Headers({ 'Content-Type': 'application/json' });
    for (const name of FORWARDED_HEADERS) {
      const value = response.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(JSON.stringify(data), { status: response.status, headers });
  } catch {
    if (signal?.aborted) throw abortError();
    if (controller.signal.aborted) {
      return aiErrorResponse(504, 'timeout', 'The AI service took too long to answer. Try a shorter question.');
    }
    return aiErrorResponse(502, 'unreachable', 'The secure AI service could not be reached. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
};

export interface AiGatewayRequest {
  feature: AiFeature;
  /** A Gemini generateContent body: contents, system_instruction, generationConfig. */
  body: unknown;
  model?: string;
  /** False when only the named model may answer. */
  allowFallback?: boolean;
  signal?: AbortSignal;
}

export const requestAiGateway = async (
  { feature, body, model, allowFallback = true, signal }: AiGatewayRequest,
  deps: AiGatewayDeps,
): Promise<Response> => {
  if (signal?.aborted) throw abortError();

  let url: URL;
  try {
    url = resolveGatewayUrl(deps.endpoint ?? AI_GATEWAY_URL, deps.origin);
  } catch (error) {
    return aiErrorResponse(503, 'gateway-misconfigured', error instanceof Error ? error.message : 'The secure AI service address is not valid.');
  }

  let token: string;
  try {
    token = await deps.getToken({ interactive: true });
  } catch (error) {
    if (signal?.aborted) throw abortError();
    return aiErrorResponse(401, 'sign-in-required', error instanceof AiSignInError ? error.message : 'Sign in again to use AI.');
  }

  const payload = JSON.stringify({ feature, body, model, allowFallback });
  return send(url, { method: 'POST', token, payload, signal }, deps);
};

export type AiGatewayState = 'ready' | 'needs-consent' | 'not-configured' | 'unavailable';

export interface AiGatewayStatus {
  state: AiGatewayState;
  /** Plain-language reason when the state is not "ready". */
  message: string;
}

/**
 * Asks the gateway whether AI is set up. Never shows a sign-in popup: when Microsoft
 * needs the person to confirm access, the state is "needs-consent" and the first AI
 * request they make shows the popup.
 */
export const fetchAiGatewayStatus = async (deps: AiGatewayDeps, signal?: AbortSignal): Promise<AiGatewayStatus> => {
  let url: URL;
  try {
    url = resolveGatewayUrl(deps.endpoint ?? AI_GATEWAY_URL, deps.origin);
  } catch (error) {
    return { state: 'unavailable', message: error instanceof Error ? error.message : 'The secure AI service address is not valid.' };
  }

  let token: string;
  try {
    token = await deps.getToken({ interactive: false });
  } catch (error) {
    if (error instanceof AiSignInError && error.needsInteraction) {
      return { state: 'needs-consent', message: error.message };
    }
    return { state: 'unavailable', message: error instanceof Error ? error.message : 'Sign in again to use AI.' };
  }

  const response = await send(url, { method: 'GET', token, signal }, deps);
  const data = (await response.json().catch(() => ({}))) as { configured?: unknown; error?: { code?: unknown; message?: unknown } };
  if (response.ok) {
    return data.configured === true
      ? { state: 'ready', message: '' }
      : { state: 'not-configured', message: 'The secure AI service has no AI key yet. Ask the IT Unit.' };
  }
  const message = typeof data.error?.message === 'string' ? data.error.message : messageForStatus(response.status);
  return { state: data.error?.code === 'not-configured' ? 'not-configured' : 'unavailable', message };
};
