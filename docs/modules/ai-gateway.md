# AI gateway (`/api/ai`)

A Vercel function in this repository that makes AI requests on behalf of signed-in staff, so no browser needs an AI key. Plan and phases: [AI server gateway plan](../architecture/2026-12-09-ai-server-gateway-plan.md).

Last updated 2026-12-09 (change records: [Phase 0](../changes/2026-12-09-ai-gateway-phase0-setup.md), [Phase 1](../changes/2026-12-09-ai-gateway-phase1.md), [Phase 2](../changes/2026-12-09-ai-gateway-phase2.md)).

**Status:**
- **Phase 0 (setup):** done 2026-12-09. Entra scope and pre-authorized client, Vercel settings, new Gemini key (Production only for now).
- **Phase 1 (server):** live on production since 2026-12-09 (PR #37), set up and answering signed-in staff.
- **Phase 2 (browser):** live on production since 2026-12-09 (PR #39). All six AI features can use the gateway, behind a switch that is **off**: while `VITE_AI_GATEWAY_URL` and `VITE_AI_GATEWAY_SCOPE` are empty, they call Google directly as before.

## How a request is handled

1. The browser sends the request with `Authorization: Bearer <token>`. The token is a Microsoft access token for the intranet's own API scope (`api://<intranet client id>/AI.Access`).
2. The gateway checks the token:
   - it is signed by Microsoft (checked against the tenant's published keys);
   - its tenant is SCPNG, its audience is this API, and it has not expired;
   - it is a signed-in person's token carrying `AI.Access`.

   v1.0 and v2.0 tokens are both accepted.
3. It checks the request:
   - **Feature:** must be one of `ai-hub`, `strategy`, `division`, `regulatory`, `analytics`, `writing`.
   - **Content:** text only; the conversation must end with a question.
   - **Size:** a 4 MB body (Vercel itself refuses more than 4.5 MB). Instructions and conversation together may be at most:
     - 2,000,000 characters for `ai-hub`, `strategy`, `division`, `regulatory` and `analytics`. The AI Hub's Act modes send whole Acts with every question: the Capital Market Act alone is about 0.8 million characters, and all four Acts about 1.3 million.
     - 32,000 characters for `writing` (Improve with AI sends at most 4,000 characters of field text).

     Owner decision, 2026-12-09: raise the Phase 1 limit (32,000 characters for everything) so every feature works as it does today.
   - **Model:** must be in the allow-list built from `src/config/geminiModels.ts`; retired names are mapped to current ones.
   - **Answer length:** capped at 8,192 output tokens.
   - **Other fields:** unknown request fields (tools, files) are dropped.
4. It calls Gemini with the server-held key, sent in the `x-goog-api-key` header, never in the URL. It retries and falls back the same way as `src/services/geminiClient.ts`:
   - an overloaded model is retried after 1 s and 2 s;
   - then each fallback model is tried once;
   - a rejected key or request is returned straight away.
5. It logs one line per request: Entra object id, feature, model, status, milliseconds and whether a fallback answered. It never logs the question or the answer.

## Contract

It matches the browser client on PR #23 (`src/services/aiGatewayClient.ts`, `useAiService`).

| Call | Answer |
|---|---|
| `GET /api/ai?feature=x` | `{ configured, features, providers }`, e.g. `{ "configured": true, "features": [...], "providers": ["gemini"] }` |
| `POST /api/ai` with `{ feature, body, preferredProvider?, model?, models?, allowFallback? }` (`body` is a Gemini generateContent body) | Gemini's JSON answer, with headers `X-AI-Provider: gemini`, `X-AI-Model`, `X-AI-Fallback` |
| Any failure | `{ "error": { "code", "message" } }` with a plain-language message |

| Status / code | When |
|---|---|
| 401 `unauthenticated` | No token, or it failed a check (the message says which kind) |
| 400 `unknown-feature`, `text-only`, `invalid-request`, `model-not-allowed`, `invalid-json`, `provider-rejected-request` | Request refused |
| 413 `request-too-large` | Over the size limits |
| 429 `rate-limit` | Google quota reached |
| 503 `not-configured`, `provider-credentials`, `model-unavailable`, `unavailable`, `provider-unavailable` | Settings missing, key rejected, model unavailable, Google overloaded, or a non-Gemini provider required without fallback |
| 502 / 504 `network` / `timeout` | Google unreachable, or no answer within 280 s |

Only Gemini is served. A request preferring another provider is answered by Gemini with `X-AI-Fallback: true`, unless it sets `allowFallback: false`.

## Browser side (Phase 2)

| File | Role |
|---|---|
| `src/config/aiConnection.ts` | The switch. On only when both `VITE_AI_GATEWAY_URL` and `VITE_AI_GATEWAY_SCOPE` are set. |
| `src/services/aiClient.ts` | `requestAiContent({ feature, apiKey, body, model, fallbackModels, signal })`: the one call every feature makes. Gateway on: to `/api/ai`. Gateway off: straight to Google with the SharePoint key (`geminiClient.ts`). `readAiErrorMessage` shows the gateway's plain messages as they are. |
| `src/services/aiGatewayClient.ts` | Sends to the gateway with the token. Every failure (sign-in, timeout after 290 s, network, a non-JSON error page) comes back as a Response in the gateway's error shape. Only a cancel by the person throws. |
| `src/services/aiGatewayAuth.ts` | Gets the `AI.Access` token from MSAL: silent first. A popup appears only for a request the person started, never for the background status check. |
| `src/hooks/useAiStatus.ts` | Replaces `useGeminiApiKey` in the features: whether AI can be used, and a plain reason when not. Gateway on: asks `GET /api/ai`; no key is read in the browser. Gateway off: reads the key from SharePoint as before. |

The six features and their `feature` names: AI Hub (`ai-hub`), Strategy analysis (`strategy`), Division analysis (`division`), Regulatory intelligence (`regulatory`), Website analytics (`analytics`) and Improve with AI (`writing`).

**Admin > API & Integrations**, with the gateway on:
- the key box becomes a status line ("Configured on the server", or the reason it is not);
- the test button sends a short test through `/api/ai` for each model the intranet uses, with the admin's own sign-in;
- the Improve with AI switch and model are still saved in SharePoint (`AITextAssistSettings`).

**Turning it on (after Phase 0):** in Vercel, set `VITE_AI_GATEWAY_URL=/api/ai` and `VITE_AI_GATEWAY_SCOPE=api://<intranet client id>/AI.Access`, then redeploy (`VITE_` values are fixed at build time). **Turning it off:** clear either setting and redeploy.

What staff see before Phase 0 is done, if the switch is turned on too early: the AI features are disabled, with "The secure AI service is not set up in Microsoft Entra yet. Ask the IT Unit."

## Settings (Vercel, server-only)

Set these in Vercel under Project > Settings > Environment Variables. Never use a `VITE_` prefix: those values are copied into the browser.

| Variable | Value |
|---|---|
| `GEMINI_API_KEY` | A Gemini key restricted to the Generative Language API (a new one; see the plan's Phase 0) |
| `AI_ALLOWED_TENANT_ID` | The SCPNG Entra tenant id |
| `AI_TOKEN_AUDIENCE` | `api://<intranet client id>,<intranet client id>` (both forms, comma-separated) |
| `AI_REQUIRED_SCOPE` | Optional; defaults to `AI.Access` |

Without the tenant and audience, every call answers 503 `not-configured`. Without the key, `GET` reports `configured: false` and `POST` answers 503.

## Entra setup it relies on (Phase 0)

On the intranet's app registration:
1. Under **Expose an API**, set the Application ID URI (`api://<client id>`) and add the delegated scope `AI.Access` (admins and users can consent).
2. Under **Authorized client applications**, add the intranet's own client id for `AI.Access`, so staff are not asked to consent. Do not use "Grant admin consent" for this: it also grants every other permission the app requests.

Done on production 2026-12-09. The tokens are version 1.0 (`aud` = `api://<client id>`, issuer `https://sts.windows.net/<tenant>/`); the gateway accepts both versions.

## Files

| File | Role |
|---|---|
| `api/ai.ts` | Vercel route: `GET` and `POST` |
| `api/_lib/aiGateway.ts` | Request handling, error mapping, logging |
| `api/_lib/microsoftToken.ts` | Microsoft token check (`jose`) |
| `api/_lib/requestRules.ts` | Features, models, size and field rules |
| `api/_lib/geminiProvider.ts` | Gemini call with retry and fallback |
| `api/_lib/*.test.ts` | 48 tests (run with `npx vitest run api`) |
| `src/services/aiGatewayClient.test.ts`, `aiGatewayAuth.test.ts` | 16 tests for the browser side, including that its feature list matches the server's |
| `vercel.json` | `/api/*` excluded from the page rewrite and cache header. Fluid compute on, and `maxDuration` 300 s (the Hobby maximum with Fluid compute). The server stops waiting for Google at 280 s and the browser at 290 s, so a plain message always arrives before Vercel ends the function. |
| `tsconfig.api.json` | Strict type check for `api/` (`npm run typecheck:api`, also in CI) |

Files under `api/_lib` start with an underscore, so Vercel does not publish them as routes.

## Local development

The Vite dev server does not run `/api`. Use `vercel dev` (Vercel CLI, signed in and linked to the project) with the settings above in `.env.local`, or point the browser at a preview deployment.

To see the browser side with the switch on, put the two `VITE_AI_GATEWAY_*` settings in `.env.development.local` (ignored by git) and restart `npm run dev`. Until `/api` runs locally and Phase 0 is done, the features show why AI is not available.
