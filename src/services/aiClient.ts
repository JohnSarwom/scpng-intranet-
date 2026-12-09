/**
 * aiClient: the one call every AI feature makes.
 *
 * Routes the request by the switch in src/config/aiConnection.ts:
 * - gateway on: to /api/ai with the person's Microsoft sign-in (the key stays on the server);
 * - gateway off: straight to Google with the key from SharePoint, as before.
 *
 * Either way the caller gets a fetch Response with a Gemini generateContent answer,
 * or an error body whose message can be shown as it is (see readAiErrorMessage).
 */

import { USE_AI_GATEWAY } from '@/config/aiConnection';
import { generateGeminiContent } from './geminiClient';
import { aiErrorResponse, requestAiGateway, type AiFeature } from './aiGatewayClient';
import { getAiGatewayToken } from './aiGatewayAuth';

export type { AiFeature } from './aiGatewayClient';

export const AI_NOT_SET_UP_MESSAGE = 'AI is not set up yet. Ask the IT Unit.';

export interface AiContentRequest {
  /** Which part of the intranet is asking; the gateway only accepts known features. */
  feature: AiFeature;
  /** Gateway off only: the key from useAiStatus. Ignored when the gateway is on. */
  apiKey?: string | null;
  /** A Gemini generateContent body: contents, system_instruction, generationConfig. */
  body: unknown;
  model?: string;
  /** Pass [] when only the named model may answer. */
  fallbackModels?: readonly string[];
  signal?: AbortSignal;
}

export const requestAiContent = async (
  { feature, apiKey, body, model, fallbackModels, signal }: AiContentRequest,
  useGateway: boolean = USE_AI_GATEWAY,
): Promise<Response> => {
  if (useGateway) {
    return requestAiGateway(
      { feature, body, model, allowFallback: fallbackModels === undefined || fallbackModels.length > 0, signal },
      { getToken: getAiGatewayToken },
    );
  }
  const key = apiKey?.trim();
  if (!key) return aiErrorResponse(503, 'not-configured', AI_NOT_SET_UP_MESSAGE);
  return generateGeminiContent({ apiKey: key, body, model, fallbackModels, signal });
};

/** Code of an error from the gateway (or this client), which carries a plain message. Google's own codes are numbers. */
export const readGatewayErrorCode = (data: unknown): string | undefined => {
  const code = (data as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === 'string' ? code : undefined;
};

/**
 * Text to show for a failed AI response. The gateway's messages are written for staff
 * and are shown as they are; Google's own errors keep the technical form used before.
 */
export const readAiErrorMessage = async (response: Response): Promise<string> => {
  const data = (await response.json().catch(() => ({}))) as { error?: { message?: unknown } };
  const message = typeof data?.error?.message === 'string' ? data.error.message : '';
  if (readGatewayErrorCode(data) && message) return message;
  return `Gemini API request failed: ${response.status} ${response.statusText} - ${message}`;
};
