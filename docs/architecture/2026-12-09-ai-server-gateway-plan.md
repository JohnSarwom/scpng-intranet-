# Plan: AI requests through a server gateway (no AI keys in browsers)

| | |
|---|---|
| **Date** | 2026-12-09 |
| **Status** | Recommendations D1 to D5 accepted by the owner on 2026-12-09. Phase 1 live on production since 2026-12-09 (PR #37), answering "not set up" until Phase 0 is done ([record](../changes/2026-12-09-ai-gateway-phase1.md), [module doc](../modules/ai-gateway.md)). Phase 2 (browser side, behind a switch that is off) live on production since 2026-12-09 (PR #39, [record](../changes/2026-12-09-ai-gateway-phase2.md)). Owner, 2026-12-09: gateway size limits raised per feature (D3), because the AI Hub sends whole Acts. Phase 0 (Entra scope, Vercel settings, new key) done on 2026-12-09 ([record](../changes/2026-12-09-ai-gateway-phase0-setup.md)); the gateway answers signed-in staff. Phase 3 (switch on in a preview) is next. |
| **Replaces** | The "quick fix" of giving all staff Read on `InternalAppSettings` |
| **Related** | [2026-12-08 AI settings move](../changes/2026-12-08-ai-settings-to-sharepoint.md), PR #23 (`feat/workflow-studio`, open: shared AI routing with gateway support) |

## The problem

Every AI feature calls Google (Gemini) straight from the person's browser, so each browser must first fetch the Gemini key from the SharePoint list `InternalAppSettings`. That causes two problems:

1. **Staff without site access get no AI.** The list inherits the site's permissions. Staff who only have "Everyone except external users" cannot read it, so the key never loads and every AI feature is hidden for them. On 2026-12-08 that was 4 of the 35 staff the site knows, plus everyone never added to the site.
2. **The key is exposed.** Anyone who can use AI today can copy the key from the browser's network log and use it elsewhere, against the organisation's Google quota and bill. The Groq key in the same list has the same exposure.

## The fix in one paragraph

Add a small server function to the intranet's own Vercel deployment, at `/api/ai`. The browser sends it the AI request together with the person's Microsoft sign-in token. The function checks that the token is real and comes from the SCPNG tenant, adds the Gemini key from a server-only Vercel setting, calls Google, and returns the answer. No browser ever sees a key, and every signed-in staff member can use AI whatever their SharePoint access.

```
Browser (signed in with Microsoft)
   │  POST /api/ai  { feature, model, body }   Authorization: Bearer <Microsoft token for the intranet's AI scope>
   ▼
Vercel function /api/ai  (same site, same deploy)
   │  1. verify token: signature (Microsoft keys), tenant, audience, expiry
   │  2. check request: known feature, allowed model, size limit, output cap
   │  3. call Gemini with GEMINI_API_KEY (server-only setting); retry / fall back as today
   │  4. log who, feature, model, status, time taken (never the text)
   ▼
Google Gemini  (Groq optional as fallback)
```

## What already exists

- **One browser helper for Gemini.** All six AI features (Improve with AI, AI Hub, Strategy, Division, Regulatory and Website Analytics chats) call `generateGeminiContent()` in `src/services/geminiClient.ts`. Only the API Management "Test" button calls Google on its own. Switching that one helper switches everything.
- **The browser half of a gateway, on PR #23.** `src/services/aiGatewayClient.ts` and `src/hooks/useAiService.ts` already send requests to a gateway address (`VITE_AI_GATEWAY_URL`) with a Microsoft token for a gateway scope (`VITE_AI_GATEWAY_SCOPE`). They expect:
  - `GET ?feature=x`, which returns `{ configured, features, providers }`;
  - `POST { feature, body, preferredProvider, model, models, allowFallback }`.

  The server half was never built. This plan builds the server to that same contract, so PR #23 works with it unchanged.
- **Not reusable:** `supabase/functions/ai-chat` dates from the first commit. It reads the key from Supabase, which is being retired, and checks nobody's identity.
- **Dead code:** `src/modules/licensing/hooks/useAiFeatures.ts` calls Groq from the browser (`dangerouslyAllowBrowser`), but nothing imports it. Delete it.

## Decisions for the owner

| # | Decision | Recommendation | Why |
|---|---|---|---|
| D1 | How the server knows who is asking | **A dedicated sign-in scope.** On the intranet's existing app registration, use "Expose an API" to add the scope `api://<intranet client id>/AI.Access`. The browser asks MSAL for a token for that scope; the server checks it against Microsoft's published keys. | This is the standard way, and the token can only be used for AI. The alternative (sending the person's Graph token and checking it by calling Graph `/me`) needs no Azure setup, but it hands the server a token that can read SharePoint and send mail. **Needs:** an Entra admin to add the scope and, if the tenant blocks user consent, grant admin consent. |
| D2 | Where the server runs | **Vercel function in this repository** (`api/ai.ts`). | It ships with the site and lives at the same address, so no CORS is needed. Keys go in Vercel's environment settings. PR #23's notes mention Cloudflare; a Cloudflare Worker would also work, but it means a second platform to run and secure. |
| D3 | Per-person limit | **Start with a cap on request size and answer length, plus logging; add a per-person hourly limit only if logs show abuse.** Size caps set per feature on 2026-12-09 (owner): 2,000,000 characters for the AI Hub and analysis chats, 32,000 for Improve with AI. | A reliable per-person counter needs a store (for example Vercel KV), which adds cost and setup. Google's own quota stays as the backstop. |
| D4 | Groq | **Keep it as a server-side fallback only if PR #23 merges.** Otherwise drop it and delete the `GroqAPIKey` item. | Main does not use Groq. |
| D5 | Order with PR #23 | **Merge PR #23 first (or rebase this work onto it), then build the gateway to its contract.** | This avoids two different browser routes to the gateway. If PR #23 is not ready, switch `geminiClient.ts` on `main` to the same contract; PR #23 then needs only its settings. |

## Phases

### Phase 0: prerequisites (owner / IT, no code)

1. **Entra (D1).** On the intranet app registration, set the Application ID URI and add the delegated scope `AI.Access`. Allow user consent, or grant admin consent.
2. **Vercel.** Add the server-only settings, without the `VITE_` prefix so they never reach the browser:
   - `GEMINI_API_KEY`;
   - `GROQ_API_KEY` (optional);
   - `AI_ALLOWED_TENANT_ID` (the SCPNG tenant);
   - `AI_TOKEN_AUDIENCE` (the intranet client id).

   Confirm the plan's function time limit; the function needs about 60 s for long chat answers.
3. **Google Cloud.** Create a **new** Gemini key restricted to the Generative Language API. The current key has been visible in browsers and should be retired at the end of Phase 4.

### Phase 1: build the gateway (code)

- `api/ai.ts` (Vercel Node function, web-standard `Request`/`Response`):
  - **Sign-in check:** verify the token with the `jose` library against `https://login.microsoftonline.com/<tenant>/discovery/v2.0/keys`. Check issuer, tenant (`tid`), audience, expiry and the `AI.Access` scope. Reject with 401 and a plain message.
  - **Request check:** allow only the known features; models from the allow-list in `src/config/geminiModels.ts`; a 32,000-character input limit (reuse `aiRequestPolicy`); an output cap (`maxOutputTokens`); text parts only.
  - **Provider call:** move the retry and model-fallback logic from `geminiClient.ts` into a shared module used by the server. Add Groq only if D4 says so.
  - **`GET`:** health check returning `{ configured, features, providers }` and the Improve-with-AI settings, so browsers no longer need to read SharePoint for them.
  - **Logging:** who (user id from the token, not the name), feature, model, status and time taken. Never the prompt or the answer.
- `vercel.json`: change the catch-all rewrite to `/((?!api/).*)` so `/api/ai` reaches the function. Set `maxDuration` for it.
- Add the `jose` dependency.
- Tests:
  - token check, using a locally signed test key: good token; wrong tenant, audience, expiry and scope;
  - request checks;
  - fallback order;
  - the response contract PR #23 expects.
- Local development: `vercel dev`, or a Vite proxy to a preview deployment. Document whichever is chosen.

### Phase 2: point the browser at the gateway (behind a switch)

- `VITE_AI_GATEWAY_URL=/api/ai` and `VITE_AI_GATEWAY_SCOPE=api://<client id>/AI.Access` turn the gateway on. While they are empty, the old direct path still works, so the change can be rolled back with a setting.
- `geminiClient.ts`: when the gateway is on, send to it with a token from MSAL (`acquireTokenSilent` for the scope) instead of calling Google.
- Replace `useGeminiApiKey` with `useAiStatus`, which asks the gateway's health check whether AI is configured. Update the six features: they stop asking for a key.
- API Management:
  - the key field becomes a read-only status ("Configured on the server");
  - "Test" calls the gateway;
  - the Improve-with-AI switch and model stay. They can be saved in SharePoint as now, or as Vercel settings; decide in Phase 1.
- Delete `src/modules/licensing/hooks/useAiFeatures.ts`.

### Phase 3: prove it, then go live

1. Preview deployment with the switch on.
2. Test as an ordinary staff member who **cannot** read `InternalAppSettings` (one of the four found on 2026-12-08): Improve with AI and one chat must work.
3. Test as an admin: API Management test and status.
4. Confirm in the browser's network log that no request carries a Google key and nothing goes to `generativelanguage.googleapis.com`.
5. Turn the switch on in production and recheck steps 2 and 4.

### Phase 4: remove the keys from the browser's reach

1. Delete the `GeminiAPIKey` and `GroqAPIKey` items from `InternalAppSettings`.
2. Retire the old Gemini key in Google Cloud. Production uses the new one from Phase 0.
3. Remove the direct-to-Google code path, the switch's fallback, and `VITE_GEMINI_API_KEY` from `.env.example`.
4. `InternalAppSettings` now holds no secrets. If browsers still read settings from it, give "Everyone except external users" **Read** on that list only, which is now safe. Or serve the settings from the gateway's health check and leave the list as it is.

### Phase 5: records

- Change record per phase in `docs/changes/`; update `docs/modules/ai-assistant-integrations.md` and the API Management help text.
- Update [the 2026-12-08 record](../changes/2026-12-08-ai-settings-to-sharepoint.md) follow-up as done.

## Risks and how they are handled

| Risk | Handling |
|---|---|
| Entra admin consent is not available | Fall back to D1's alternative (Graph `/me` check) for Phase 1 only. Tokens are never logged or stored, and the dedicated scope comes in later. |
| Vercel time limit cuts off long chat answers | Set `maxDuration`, and cap answer length on the server. 2026-12-09: Google took up to 91 s, so Fluid compute is on and the limits are 300 s (Vercel), 280 s (server) and 290 s (browser). |
| Gateway outage takes AI down for everyone | Plain-language error ("The secure AI service could not be reached"). Phase 2's switch can restore the direct path until Phase 4. |
| Misuse by a signed-in user | Size and output caps, tenant-only tokens, logs of who used what. Add a per-person limit (D3) if needed. |
| Privacy: staff text passes through the server | The server forwards it to Google as the browser does today; it is not stored or logged. |
| PR #23 and `main` drift apart | D5: build to PR #23's contract; one shared provider module. |

## What "done" looks like

- A staff member with no SharePoint site access can use Improve with AI and the chats.
- No Google or Groq key is readable from any browser, SharePoint list or `VITE_` setting.
- The old Gemini key is retired; the new one exists only in Vercel.
- Admins can see whether AI is configured and test it from API Management.
