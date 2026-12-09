# AI gateway (`/api/ai`)

A Vercel function in this repository that makes AI requests on behalf of signed-in staff, so no browser needs an AI key. Plan and phases: [AI server gateway plan](../architecture/2026-12-09-ai-server-gateway-plan.md).

Last updated 2026-12-09 ([change record](../changes/2026-12-09-ai-gateway-phase1.md)).

**Status:** Phase 1 live on production since 2026-12-09 (PR #37): the function and its tests. Until its settings are added, `/api/ai` answers 503 `not-configured`. The intranet does not call it yet; that is Phase 2. It answers only once its settings below are added in Vercel.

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
   - **Size:** at most 32,000 characters of instructions and conversation, and a 256 KB body.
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
| 502 / 504 `network` / `timeout` | Google unreachable, or no answer within 55 s |

Only Gemini is served. A request preferring another provider is answered by Gemini with `X-AI-Fallback: true`, unless it sets `allowFallback: false`.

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
2. Grant consent if the tenant does not allow user consent.

## Files

| File | Role |
|---|---|
| `api/ai.ts` | Vercel route: `GET` and `POST` |
| `api/_lib/aiGateway.ts` | Request handling, error mapping, logging |
| `api/_lib/microsoftToken.ts` | Microsoft token check (`jose`) |
| `api/_lib/requestRules.ts` | Features, models, size and field rules |
| `api/_lib/geminiProvider.ts` | Gemini call with retry and fallback |
| `api/_lib/*.test.ts` | 46 tests (run with `npx vitest run api`) |
| `vercel.json` | `/api/*` excluded from the page rewrite and cache header; `maxDuration` 60 s |
| `tsconfig.api.json` | Strict type check for `api/` (`npm run typecheck:api`, also in CI) |

Files under `api/_lib` start with an underscore, so Vercel does not publish them as routes.

## Local development

The Vite dev server does not run `/api`. Use `vercel dev` (Vercel CLI, signed in and linked to the project) with the settings above in `.env.local`, or point the browser at a preview deployment. Phase 2 will add whichever is chosen.
