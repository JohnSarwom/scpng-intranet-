# AI gateway, Phase 2: the intranet can use /api/ai, behind a switch

| | |
|---|---|
| **Date** | 2026-12-09 |
| **Status** | Live on production (2026-12-09) with the switch off: staff still use the direct path. Phase 0 done the same day ([record](2026-12-09-ai-gateway-phase0-setup.md)); turning it on waits for the Phase 3 test. |
| **Programme step** | [AI server gateway plan](../architecture/2026-12-09-ai-server-gateway-plan.md), Phase 2 |
| **Branch / PR / commits** | `feat/ai-gateway-phase2` (from `docs/ai-gateway-phase1-merged`, which is `main` at 8b31554 plus the PR #38 record update), PR #39, commits 0b8336b and 26e8391 (code), 6fd4803 and adeff24 (code graph), merge commit 6b2baf7 |
| **Decisions used** | Owner, 2026-12-09: start Phase 2 behind an on/off setting. Owner, 2026-12-09: raise the gateway's size limits per feature so the AI Hub's Act modes and the analysis chats work as today (chosen over moving the Acts onto the server, or keeping the tight limit). |

## Why

The six AI features call Google from each browser with a key read from SharePoint, so staff who cannot read `InternalAppSettings` get no AI, and anyone who can read it can copy the key. Phase 1 put a gateway on the server that holds the key. This change lets the features use it.

While building it, the Phase 1 size limit (32,000 characters) turned out to be far too small. The AI Hub's Act modes send whole Acts with every question (the Capital Market Act alone is about 0.8 million characters, all four Acts about 1.3 million), so they would have stopped working through the gateway.

## What changed for users

Nothing while the switch is off, which is how this ships. The visible text changes only where AI is not available: the old "add VITE_GEMINI_API_KEY to your .env file" messages now say "AI is not set up yet. Ask the IT Unit."

Once the switch is on (after Phase 0), staff who could not use AI before can, and no AI key reaches any browser.

## Technical changes

| Area | Change |
|---|---|
| `src/config/aiConnection.ts` (new) | The switch: on only when both `VITE_AI_GATEWAY_URL` and `VITE_AI_GATEWAY_SCOPE` are set. Reads only those two values (passing `import.meta.env` whole would copy every `VITE_` value into the bundle). |
| `src/services/aiClient.ts` (new) | `requestAiContent`, the one call every feature makes: gateway on, to `/api/ai`; gateway off, to Google as before. `readAiErrorMessage` shows the gateway's plain messages and keeps the old form for Google's own errors. |
| `src/services/aiGatewayClient.ts` (new) | Gateway client and status check. Same request shape as PR #23's client. Sign-in, timeout (290 s), network and non-JSON failures come back as error Responses with plain messages; only a cancel throws. A cancel during sign-in stops the request. |
| `src/services/aiGatewayAuth.ts` (new) | `AI.Access` token from MSAL: silent first, popup only for requests the person started. An unknown scope (Entra not set up) gets its own message. |
| `src/hooks/useAiStatus.ts` (new) | Whether AI can be used, with a plain reason. Gateway on: asks `GET /api/ai`. Gateway off: the SharePoint key, as before. |
| `src/hooks/useGeminiApiKey.ts` | Takes `{ enabled }`; `useAiStatus` turns it off while the gateway is on, so the key is not read. |
| AI Hub, Strategy, Division, Regulatory and Website analytics chats; `aiTextService.ts` and `AiImproveButton.tsx` | Use `useAiStatus` and `requestAiContent` with their feature name instead of reading the key and calling Google. Error messages come from `readAiErrorMessage`. Improve with AI tells "Google busy" apart from "not set up". |
| `src/components/admin/ApiManagement.tsx` | Gateway on: the key box becomes a status line; the test goes through `/api/ai` with the admin's sign-in, one model at a time with no fallback; the key is neither read nor saved. Gateway off: unchanged. |
| `src/modules/licensing/hooks/useAiFeatures.ts` (deleted) and its export | Unused; it called Groq from the browser. |
| `vercel.json`, `api/_lib/aiGateway.ts` | Time limits raised because Google took up to 91 s to answer on 2026-12-09. Fluid compute is turned on (`"fluid": true`), so the function may run 300 s (`maxDuration`, the Hobby maximum per Vercel's docs). The server stops waiting for Google at 280 s (was 55 s) and the browser at 290 s (was 65 s). |
| `api/_lib/requestRules.ts` | Body limit 256 KB → 4 MB. Text budget per feature: 2,000,000 characters for the chats and AI Hub, 32,000 for `writing`. |
| Tests | `src/services/aiGatewayClient.test.ts` (12) and `aiGatewayAuth.test.ts` (4), new; `api/_lib/requestRules.test.ts` updated (a whole-Acts request is accepted; each budget is enforced). |
| `.env.example` | The two switch settings, commented out. |
| Docs | `docs/modules/ai-gateway.md` (browser side, limits, how to turn it on and off); plan status. |

## Data and SharePoint changes

None. To turn the switch on later (after Phase 0), set in Vercel `VITE_AI_GATEWAY_URL=/api/ai` and `VITE_AI_GATEWAY_SCOPE=api://<intranet client id>/AI.Access`, then redeploy.

## How it was checked

- Tests:
  - `npx vitest run api` plus the new browser tests: 68 passed (48 gateway, 16 browser side, 4 Improve-with-AI settings).
  - `node scripts/run-strategy-tests.mjs`: 156 pass, 0 fail.
  - `node scripts/check-typescript-baseline.mjs`: no new diagnostics (11 old ones resolved).
  - `npm run typecheck:api`: clean.
  - `npm run build`: succeeded.
  - ESLint: new files clean. The six changed feature files have the same counts as before (their old `any` warnings remain).
  - A plain `npx vitest run` of the whole repository shows 21 failing files. They also fail without this change: node:test files that vitest cannot run, and two CSV helper tests (`src/tests/csv-*.test.ts`, unchanged since the first commit). CI does not run that command.
- Local browser (dev server, signed in with the account used for the earlier tests; its app role cannot open Admin or the IT request form):
  - **Switch off:** the AI Hub showed as ready. A short question (Use KB off, so no Act text was sent) went straight to Google with the SharePoint key, as before. It was answered after 91 s.
  - **Switch on**, with the two settings in a temporary `.env.development.local` (deleted afterwards): the AI Hub disabled its chat and showed "The secure AI service is not set up in Microsoft Entra yet. Ask the IT Unit." Microsoft refuses the token with AADSTS500011 because the Application ID URI does not exist yet (Phase 0). No request went to Google.
- For comparison, the same question on the live site (old code) got a 503 from Google after 49 s and was retrying. Google was slow on 2026-12-09.
- **Live site, after the deploy of PR #39:**
  - `GET /api/ai` still answers 503 `not-configured`, with `Cache-Control: no-store`.
  - The AI Hub opened with its chat box enabled and no "not set up" warning, so the direct path still works with the switch off. No question was sent, because Google was answering slowly that day.
- **Not checked:**
  - A real answer through the gateway: Phase 0 (Entra scope, server key) is not done. This is Phase 3.
  - That the key is never fetched with the switch on, by watching the network. The browser's network buffer had already dropped the page-load requests. The code turns the key query off (`enabled: !USE_AI_GATEWAY`).
  - Admin > API & Integrations in the browser: the test account's app role cannot open it.
  - The four analysis chats and Improve with AI in the browser. The test account cannot open the IT request form (`forms:read`). They share the AI Hub's code path, covered by the tests above.

## Follow-ups and open items

- **Answer time.** On 2026-12-09 Google took 49 to 91 s to answer, so the limits were raised to 300 s (Vercel), 280 s (server) and 290 s (browser). The project's plan could not be read through the Vercel connector (no access to the team), so the limits follow Vercel's documented Hobby maximum with Fluid compute. PR #39's preview deployment built and deployed with these settings, so Vercel accepts them. A slower answer than 280 s would still fail through the gateway, where the direct path would keep waiting. Fluid compute also changes how Vercel bills the function (active CPU time); with one small function this should stay within the free allowance, but it has not been measured.
- **Improve with AI settings.** These are still read from `InternalAppSettings`. Staff who cannot read the list get the defaults (on, Flash-Lite), so if an admin turns the button off, those staff still see it. Fix by serving the settings from the gateway's `GET`, as the plan suggests for Phase 4.
- Phase 0 (owner/IT), then Phase 3 tests, then Phase 4 (remove the direct path and the SharePoint key, retire the old key).
- `groq-sdk` was only used by the deleted licensing hook. The dependency can be removed separately.

## How to undo it

With the switch off this changes nothing for users. Once on, clear `VITE_AI_GATEWAY_URL` or `VITE_AI_GATEWAY_SCOPE` in Vercel and redeploy to return to the direct path. To remove the code, revert the commit.

## History

- 2026-12-09: built on branch `feat/ai-gateway-phase2`; record written.
- 2026-12-09: committed on the branch (not pushed).
- 2026-12-09: time limits raised (Fluid compute, 300 s); pushed; PR #39 opened; all checks passed, including the Vercel preview.
- 2026-12-09: PR #38 merged (35958da), then PR #39 merged to `main` (6b2baf7); Vercel production deploy succeeded; checked on the live site. Status: live, switch off.
- 2026-12-09: Phase 0 done; the gateway answers signed-in staff. Switch still off.
