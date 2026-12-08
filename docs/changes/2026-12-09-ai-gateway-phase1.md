# AI gateway, Phase 1: server function at /api/ai

| | |
|---|---|
| **Date** | 2026-12-09 |
| **Status** | In review (PR #37); not used by the intranet yet |
| **Programme step** | [AI server gateway plan](../architecture/2026-12-09-ai-server-gateway-plan.md), Phase 1 |
| **Branch / PR / commits** | `feat/ai-gateway-phase1` (from `main` at 3c495a0), PR #37, commit 48d2dbb |
| **Decisions used** | Owner, 2026-12-09: proceed with the plan's recommendations: D1 dedicated `AI.Access` sign-in scope, D2 Vercel function in this repository, D3 size caps and logging first, D4 Groq only if PR #23 merges, D5 build to PR #23's contract. |

## Why

AI features call Google from each browser, so every browser must read the Gemini key from SharePoint. Staff without site access get no AI, and anyone with access can copy the key. The plan moves the key behind a server function. This change builds that function. Nothing in the intranet uses it until Phase 2.

## What changed for users

Nothing yet. The function exists, but no page calls it, and it answers "not set up" until its Vercel settings are added.

## Technical changes

| Area | Change |
|---|---|
| `api/ai.ts` (new) | Vercel function, `GET` and `POST` at `/api/ai`. |
| `api/_lib/aiGateway.ts` (new) | Checks the sign-in and the request, calls Gemini, maps Google's failures to plain messages, adds `X-AI-Provider/Model/Fallback` headers, logs who, feature, model, status and time (never text). Contract matches PR #23's `aiGatewayClient`. |
| `api/_lib/microsoftToken.ts` (new) | Verifies Microsoft access tokens with `jose` against the tenant's published keys. Checks tenant, audience (App ID URI or client id), expiry, v1/v2 issuer and the `AI.Access` delegated scope. |
| `api/_lib/requestRules.ts` (new) | Allowed features and models (from `src/config/geminiModels.ts`), text-only content, 32,000-character and 256 KB limits, 8,192-token answer cap, unknown fields dropped. |
| `api/_lib/geminiProvider.ts` (new) | Server copy of the retry and fallback logic, with the key in a header instead of the URL. The browser copy (`src/services/geminiClient.ts`) stays until Phase 2/4. |
| `api/_lib/*.test.ts` (new) | 46 tests. The sign-in tests use locally made keys: good tokens (v1 and v2) are accepted; wrong tenant, issuer, audience, expired, other key, missing scope and app-only tokens are refused. |
| `vercel.json` | `api/ai.ts` gets `maxDuration: 60`. `/api/*` is excluded from the page rewrite and from the site-wide cache header. |
| `tsconfig.api.json` (new), `package.json`, CI workflow | `npm run typecheck:api` (strict) for `api/`, added as a CI step. `jose` added (5.10.0). |
| `.env.example` | The server-only settings, with a warning never to prefix them `VITE_`. |
| Docs | `docs/modules/ai-gateway.md` (new); the plan in `docs/architecture/2026-12-09-ai-server-gateway-plan.md` (new). |

## Data and SharePoint changes

None. Still to do (Phase 0, owner/IT):
- the Entra scope `AI.Access`;
- the Vercel settings `GEMINI_API_KEY`, `AI_ALLOWED_TENANT_ID`, `AI_TOKEN_AUDIENCE`;
- a new Gemini key.

## How it was checked

- `npx vitest run api`: 46 passed. `npm run typecheck:api`: clean. `npx eslint api`: clean.
- `node scripts/run-strategy-tests.mjs`: 156 pass, 0 fail. `node scripts/check-typescript-baseline.mjs`: no new diagnostics. `npm run build`: succeeded.
- The function was compiled to plain JavaScript for Node, as Vercel runs it, and called directly:
  - with no settings: 503 `not-configured`;
  - with settings but no token: 401 asking to sign in;
  - with a fake token: 401 "could not be verified".
- **Not checked:**
  - A real Vercel build and route. That needs a push, which creates a preview deployment.
  - A real Microsoft token, because the `AI.Access` scope does not exist yet.
  - A real call to Gemini through the function, because there is no server key yet.

  All three are Phase 3 checks.

## Follow-ups and open items

- Phase 0 (owner/IT): Entra scope and consent, Vercel settings, new Gemini key.
- Phase 2: point the browser at the gateway behind `VITE_AI_GATEWAY_URL` / `VITE_AI_GATEWAY_SCOPE`. Replace `useGeminiApiKey` with a status check. Turn the API Management key field into status and test. Delete the unused `src/modules/licensing/hooks/useAiFeatures.ts`.
- Choose the local development route for `/api` (`vercel dev` or a preview URL).
- Installing `jose` in this worktree ran npm against the `node_modules` shared with the main checkout. Every package the main checkout declares was still installed afterwards (checked).

## How to undo it

Revert the commit on `feat/ai-gateway-phase1`, or its merge commit. Nothing calls the function, so removing it changes nothing for users.

## History

- 2026-12-09: Phase 1 built and record written on branch `feat/ai-gateway-phase1`.
- 2026-12-09: pushed; PR #37 opened.
