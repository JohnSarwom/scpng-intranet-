# Improve with AI: settings move from Supabase to SharePoint

| | |
|---|---|
| **Date** | 2026-12-08 |
| **Status** | Live on production (2026-12-08). Open: who can read `InternalAppSettings`. |
| **Programme step** | None (part of retiring Supabase: the intranet is moving to a SharePoint-only backend) |
| **Branch / PR / commits** | `feat/ai-settings-sharepoint`, PR #35, commit 85b1571, merge commit 4ee8845 |
| **Decisions used** | Owner, 2026-12-08: move the AI button's settings off Supabase to SharePoint. |

## Why

The **Improve with AI** button (on form, task, ticket, KPI/KRA, project and risk text boxes) took its Gemini key from SharePoint, but its on/off switch and model came from the Supabase `news_api_settings` record (`prompts.text_improver_enabled`, `prompts.text_improver_model`). Supabase is being retired. Once it is switched off, the button would quietly fall back to its defaults, and whatever an admin had chosen (for example turning it off) would be lost. The key hook also waited for the Supabase session before loading the key.

## What changed for users

- Nothing visible for staff: the button behaves as before (on, Gemini 3.5 Flash-Lite, the values that were in Supabase).
- Admins: Admin > API Management still has the same switch and model choice. Saving now writes them to SharePoint. The card says where they are stored. If the ticker URL (still in Supabase) fails to save, the message says the AI settings were saved anyway.

## Technical changes

| Area | Change |
|---|---|
| `src/hooks/useAiTextAssistSettings.ts` | Reads `InternalAppSettings` > `AITextAssistSettings` (JSON in the Value column) through `getAppSetting()` once Microsoft sign-in is ready. New `AI_TEXT_ASSIST_SETTING_NAME`, `parseAiTextAssistSettingValue()`, `serializeAiTextAssistSettings()`. Missing or unreadable item gives the defaults, as before. No Supabase import. |
| `src/components/admin/ApiManagement.tsx` | Loads the AI settings from SharePoint with the key; saves them with `setAppSetting()` only when changed. Old `text_improver_*` keys are dropped from the Supabase `prompts` on the next save. Ticker URL and other non-AI settings stay in Supabase for now. Save is disabled until the SharePoint values have loaded. |
| `src/hooks/useGeminiApiKey.ts` | No longer waits for the Supabase session; waits only for Microsoft sign-in. |
| `src/hooks/useAiTextAssistSettings.test.ts` (new) | 4 tests: defaults on missing/bad value, round trip of what the admin screen writes, value fits a single-line column, missing field. |
| Docs | `docs/features/ai-text-improver-analysis.md`, `docs/modules/ai-assistant-integrations.md` (also corrected: it still described a Supabase key fallback that no longer exists), `docs/modules/it-request-form-sharepoint.md`. |

## Data and SharePoint changes

- **Done on production, 2026-12-08:** created item **`AITextAssistSettings`** (ID 3) in the `InternalAppSettings` list with the values copied from Supabase: `{"text_improver_enabled":true,"text_improver_model":"gemini-3.5-flash-lite"}`, plus a description. The live site does not read it until this change is deployed.
- Supabase `news_api_settings` was not changed. Its `text_improver_*` keys are now unused (they are removed the next time an admin saves on API Management). Its `ai_hub_model` and `ai_hub_provider` keys are also unused by the code on `main`.

## How it was checked

- `npx vitest run src/hooks/useAiTextAssistSettings.test.ts`: 4 passed. `node scripts/check-typescript-baseline.mjs`: no new diagnostics. `node scripts/run-strategy-tests.mjs`: 156 pass, 0 fail. `npm run build`: succeeded. ESLint on the three changed source files: same errors as `main` (4 existing in `ApiManagement.tsx`), none new.
- SharePoint: the new item was read back through Graph and parsed to `{ enabled: true, model: "gemini-3.5-flash-lite" }`.
- Browser (local dev server with this change, signed in as an IT officer account):
  - On the IT request form, the button showed and "Fix grammar" returned three rewrites.
  - The cached settings came from a fetch made after the SharePoint item was created.
  - No request went to `news_api_settings`.
- **Live site, after the deploy of PR #35:**
  - The new bundle contains the SharePoint setting name.
  - After the cached copy in the browser was cleared, the settings were fetched again: on, `gemini-3.5-flash-lite`.
  - The button showed on the IT request form, and "Fix grammar" returned three rewrites. Nothing was submitted.
- **Not checked:**
  - Saving from Admin > API Management. The test account's app role cannot open the admin page; the save uses the same `setAppSetting()` as the Gemini key, which already works.
  - Turning the button off through SharePoint, to see it disappear. Changing the live setting from the session was blocked as a production change. The parse behaviour is covered by the tests.

## Follow-ups and open items

- **Who can read `InternalAppSettings`.** The list inherits the site's permissions. On 2026-12-08, 4 of the 35 staff accounts known to the site, and every staff member never added to the site, only had "Everyone except external users" (Limited Access) and could not read it. For them the Gemini key does not load, so every AI feature is hidden. Fix options for the owner:
  - Give "Everyone except external users" **Read** on this list only. This exposes the Gemini and Groq keys to all staff, which is no worse than today: the browser already receives the key to call Google directly.
  - Move the AI calls behind a server-side proxy (for example a Vercel function) so no staff browser needs the key. Larger change; also lets the key be restricted.
- The ticker URL and other non-AI settings still live in Supabase.

## How to undo it

Revert the commit on `feat/ai-settings-sharepoint` (or its merge commit). The button then reads Supabase again, which still holds the same values. The `AITextAssistSettings` item can stay; nothing else reads it.

## History

- 2026-12-08: change made, SharePoint item created, record written on branch `feat/ai-settings-sharepoint`.
- 2026-12-08: PR #35 merged to `main` (4ee8845); Vercel production deploy succeeded; checked on the live site. Status: live.
