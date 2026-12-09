import { callGemini, type GeminiResult } from './geminiProvider.js';
import { createMicrosoftTokenVerifier, readBearerToken, TokenError, type VerifiedCaller } from './microsoftToken.js';
import { AI_FEATURES, MAX_REQUEST_BYTES, parseGatewayRequest, RequestRuleError, type GatewayRequest } from './requestRules.js';

/**
 * The AI gateway (/api/ai). Browsers send AI requests here with a Microsoft
 * sign-in token; the gateway checks the token and the request, then calls
 * Gemini with a key only the server holds.
 *
 *   GET  /api/ai?feature=x  -> { configured, features, providers }
 *   POST /api/ai            -> Gemini generateContent JSON, with headers
 *                              X-AI-Provider, X-AI-Model, X-AI-Fallback
 *
 * Errors are { error: { code, message } } with a plain-language message.
 * Logs record who (Entra object id), feature, model, status and time taken;
 * never the question or the answer.
 */

export interface GatewayEnv {
  geminiApiKey: string;
  tenantId: string;
  audiences: string[];
  requiredScope: string;
}

/** Server-only settings (Vercel environment variables, never VITE_). */
export const readGatewayEnv = (env: Record<string, string | undefined> = process.env): GatewayEnv => ({
  geminiApiKey: (env.GEMINI_API_KEY ?? '').trim(),
  tenantId: (env.AI_ALLOWED_TENANT_ID ?? '').trim(),
  audiences: (env.AI_TOKEN_AUDIENCE ?? '')
    .split(',')
    .map(a => a.trim())
    .filter(Boolean),
  requiredScope: (env.AI_REQUIRED_SCOPE ?? '').trim() || 'AI.Access',
});

export interface GatewayLogEntry {
  event: 'ai_request';
  user: string;
  feature: string;
  model: string;
  status: number;
  ms: number;
  fallback: boolean;
}

export interface GatewayDeps {
  env: GatewayEnv;
  /** Defaults to the Microsoft token check built from env. */
  verifyToken?: (token: string) => Promise<VerifiedCaller>;
  fetchImpl?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  log?: (entry: GatewayLogEntry) => void;
  now?: () => number;
  /**
   * Overall limit for one request, under the function's 300 s limit (vercel.json, the Hobby
   * maximum with Fluid compute). Google took up to 91 s to answer on 2026-12-09.
   */
  deadlineMs?: number;
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

const fail = (status: number, code: string, message: string, headers: Record<string, string> = {}) =>
  json({ error: { code, message } }, status, headers);

/** Turns Google's failure into a message staff can act on, without passing on key details. */
const providerFailure = async (response: Response): Promise<Response> => {
  const status = response.status;
  if (status === 401 || status === 403) {
    return fail(503, 'provider-credentials', "The AI service's Gemini key was rejected. Ask the IT Unit to check it.");
  }
  if (status === 404) return fail(503, 'model-unavailable', 'The AI model is not available right now. Ask the IT Unit to check the model settings.');
  if (status === 429) return fail(429, 'rate-limit', 'The AI service is busy. Wait a minute and try again.');
  if (status >= 500) return fail(503, 'unavailable', "Google's AI service is overloaded. Try again shortly.");
  let detail = '';
  try {
    const data = (await response.json()) as { error?: { message?: unknown } };
    if (typeof data?.error?.message === 'string') detail = ` ${data.error.message}`;
  } catch {
    /* no readable body */
  }
  return fail(400, 'provider-rejected-request', `The AI service could not handle this request.${detail}`.trim());
};

/** Reads the body as text, refusing anything over the size limit. */
const readLimitedText = async (request: Request): Promise<string> => {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) throw new RequestRuleError('This request is too large for the AI service.', 413, 'request-too-large');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_REQUEST_BYTES) {
    throw new RequestRuleError('This request is too large for the AI service.', 413, 'request-too-large');
  }
  return text;
};

export const createAiGateway = (deps: GatewayDeps) => {
  const { env } = deps;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((entry: GatewayLogEntry) => console.log(JSON.stringify(entry)));
  const deadlineMs = deps.deadlineMs ?? 280_000;
  const signInReady = !!env.tenantId && env.audiences.length > 0;
  const verifyToken =
    deps.verifyToken ??
    (signInReady
      ? createMicrosoftTokenVerifier({ tenantId: env.tenantId, audiences: env.audiences, requiredScope: env.requiredScope })
      : undefined);

  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'POST') {
      return fail(405, 'method-not-allowed', 'Use GET or POST.', { Allow: 'GET, POST' });
    }
    if (!verifyToken) {
      return fail(503, 'not-configured', 'The secure AI service has not been set up yet. Ask the IT Unit.');
    }

    const token = readBearerToken(request.headers.get('authorization'));
    if (!token) return fail(401, 'unauthenticated', 'Sign in with your SCPNG Microsoft account to use the AI service.');

    let caller: VerifiedCaller;
    try {
      caller = await verifyToken(token);
    } catch (error) {
      const message = error instanceof TokenError ? error.message : 'Your Microsoft sign-in could not be verified. Sign in again and retry.';
      return fail(401, 'unauthenticated', message);
    }

    const configured = !!env.geminiApiKey;
    if (request.method === 'GET') {
      return json({ configured, features: configured ? [...AI_FEATURES] : [], providers: configured ? ['gemini'] : [] });
    }

    let gatewayRequest: GatewayRequest;
    try {
      const text = await readLimitedText(request);
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw new RequestRuleError('The AI request was not valid JSON.', 400, 'invalid-json');
      }
      gatewayRequest = parseGatewayRequest(raw);
    } catch (error) {
      if (error instanceof RequestRuleError) return fail(error.status, error.code, error.message);
      throw error;
    }

    if (!configured) return fail(503, 'not-configured', 'The secure AI service has no Gemini key yet. Ask the IT Unit.');

    const started = now();
    const deadline = AbortSignal.timeout(deadlineMs);
    const record = (status: number, model: string, fallback: boolean) =>
      log({ event: 'ai_request', user: caller.userId, feature: gatewayRequest.feature, model, status, ms: now() - started, fallback });

    let result: GeminiResult;
    try {
      result = await callGemini({
        apiKey: env.geminiApiKey,
        body: gatewayRequest.body,
        model: gatewayRequest.model,
        fallbackModels: gatewayRequest.fallbackModels,
        signal: deadline,
        fetchImpl: deps.fetchImpl,
        wait: deps.wait,
      });
    } catch {
      const timedOut = deadline.aborted;
      record(timedOut ? 504 : 502, gatewayRequest.model, false);
      return timedOut
        ? fail(504, 'timeout', 'The AI service took too long to answer. Try a shorter question.')
        : fail(502, 'network', "The AI service could not reach Google's servers. Try again shortly.");
    }

    const fallback = result.usedFallbackModel || gatewayRequest.providerFallback;
    record(result.response.status, result.model, fallback);

    if (!result.response.ok) return providerFailure(result.response);

    let data: unknown;
    try {
      data = await result.response.json();
    } catch {
      return fail(502, 'invalid-response', 'The AI service sent an answer that could not be read. Try again.');
    }
    return json(data, 200, {
      'X-AI-Provider': 'gemini',
      'X-AI-Model': result.model,
      'X-AI-Fallback': String(fallback),
    });
  };
};
