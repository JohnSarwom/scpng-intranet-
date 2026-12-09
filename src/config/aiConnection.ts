/**
 * The switch between the two ways the intranet reaches Google's AI:
 *
 * - Gateway (VITE_AI_GATEWAY_URL and VITE_AI_GATEWAY_SCOPE both set): the browser
 *   sends AI requests to the intranet's own server function (/api/ai) with the
 *   person's Microsoft sign-in. The Gemini key stays on the server.
 * - Direct (either setting empty): the browser reads the Gemini key from SharePoint
 *   and calls Google itself, as before. Kept until Phase 4 of
 *   docs/architecture/2026-12-09-ai-server-gateway-plan.md so the switch can be undone.
 *
 * Only the public endpoint and sign-in scope belong here. Provider keys must never be
 * put in a VITE_ setting: those are copied into the browser bundle.
 */

export interface AiGatewayConfig {
  /** Where the gateway answers, e.g. "/api/ai". */
  url: string;
  /** Delegated scope the token is requested for, e.g. "api://<client id>/AI.Access". */
  scope: string;
  /** True only when both settings are present. */
  enabled: boolean;
}

const read = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export const readAiGatewayConfig = (env: Record<string, unknown>): AiGatewayConfig => {
  const url = read(env.VITE_AI_GATEWAY_URL);
  const scope = read(env.VITE_AI_GATEWAY_SCOPE);
  return { url, scope, enabled: !!url && !!scope };
};

// Named one by one: passing import.meta.env whole would copy every VITE_ value into the bundle.
const config = readAiGatewayConfig({
  VITE_AI_GATEWAY_URL: import.meta.env.VITE_AI_GATEWAY_URL,
  VITE_AI_GATEWAY_SCOPE: import.meta.env.VITE_AI_GATEWAY_SCOPE,
});

if (!config.enabled && (config.url || config.scope)) {
  console.warn(
    '[AI] Only one of VITE_AI_GATEWAY_URL and VITE_AI_GATEWAY_SCOPE is set, so the secure AI gateway stays off. Set both to turn it on.',
  );
}

export const AI_GATEWAY_URL = config.url;
export const AI_GATEWAY_SCOPE = config.scope;
export const USE_AI_GATEWAY = config.enabled;
