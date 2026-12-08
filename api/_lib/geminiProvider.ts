/**
 * Server-side call to Gemini generateContent, with the same handling of
 * Google's temporary failures as the browser helper src/services/geminiClient.ts:
 *
 * - 429 / 500 / 503 / 504 on the first model: retried after 1 s and 2 s.
 * - Still failing that way, or 404 (model retired or closed to the key):
 *   each fallback model is tried once.
 * - 400 / 401 / 403: returned at once; another model would fail the same way.
 *
 * The key travels in the x-goog-api-key header, never in the URL, so it does
 * not appear in any request log.
 */

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

const RETRY_SAME_MODEL = new Set([429, 500, 503, 504]);
const TRY_NEXT_MODEL = new Set([404, 429, 500, 503, 504]);

export interface GeminiCall {
  apiKey: string;
  body: unknown;
  model: string;
  fallbackModels?: readonly string[];
  retries?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  /** Tests replace the delay between retries. */
  wait?: (ms: number) => Promise<void>;
}

export interface GeminiResult {
  response: Response;
  /** The model that gave this response. */
  model: string;
  /** True when a fallback model answered. */
  usedFallbackModel: boolean;
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export const callGemini = async ({
  apiKey,
  body,
  model,
  fallbackModels = [],
  retries = 2,
  signal,
  fetchImpl = fetch,
  wait = sleep,
}: GeminiCall): Promise<GeminiResult> => {
  const payload = JSON.stringify(body);
  const models = Array.from(new Set([model, ...fallbackModels]));
  let last: GeminiResult | undefined;

  for (let m = 0; m < models.length; m++) {
    const attempts = m === 0 ? retries + 1 : 1;

    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) await wait(1000 * 2 ** (attempt - 1));
      signal?.throwIfAborted();

      const response = await fetchImpl(`${GEMINI_BASE_URL}/${encodeURIComponent(models[m])}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: payload,
        signal,
      });

      last = { response, model: models[m], usedFallbackModel: m > 0 };
      if (response.ok) return last;
      if (!RETRY_SAME_MODEL.has(response.status)) break;
      // Free the failed body before retrying.
      await response.body?.cancel().catch(() => undefined);
    }

    if (!last || !TRY_NEXT_MODEL.has(last.response.status)) break;
  }

  return last as GeminiResult;
};
