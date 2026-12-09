# AI gateway, Phase 0: Entra scope and Vercel settings (plus the IT request email address)

| | |
|---|---|
| **Date** | 2026-12-09 |
| **Status** | Live on production (2026-12-09): the gateway is set up and answers signed-in staff. The switch is still off, so the AI features keep using the direct path until Phase 3. IT request emails are on. |
| **Programme step** | AI server gateway plan, [Phase 0](../architecture/2026-12-09-ai-server-gateway-plan.md#phase-0-prerequisites-owner--it-no-code) |
| **Branch / PR / commits** | Configuration only, no code. Record on `docs/ai-gateway-phase0-setup`. |
| **Decisions used** | D1 (dedicated `AI.Access` sign-in scope), D2 (Vercel function, keys in Vercel settings) |

## Why

The gateway at `/api/ai` (Phase 1) and the browser side (Phase 2) are live, but the gateway answered "not set up": Entra had no `AI.Access` scope, and Vercel had none of the gateway's settings. Phase 0 provides them so the gateway can be tested (Phase 3) before the switch is turned on.

The IT request form (2026-12-08) was also waiting for the address it emails new requests to. It was set in the same session so one redeploy covers both.

## What changed for users

- Nothing visible for AI yet: the switch (`VITE_AI_GATEWAY_URL`, `VITE_AI_GATEWAY_SCOPE`) is still off, so the AI features keep calling Google directly.
- After the redeploy, each new IT request is also emailed to the IT Unit's shared automation mailbox, sent from the requester's own Outlook.

## Technical changes

| Area | Change |
|---|---|
| Entra, intranet app registration (client id `648a96d7-…`, the one in `src/config/microsoft-auth.ts`) | **Expose an API:** Application ID URI set to `api://<client id>`. Delegated scope `AI.Access` added: admins and users can consent, enabled. |
| Entra, same registration | **Authorized client applications:** the intranet's own client id added for `AI.Access` only, so staff are not asked to consent. Chosen over "Grant admin consent", which would also have granted tenant-wide every other permission the app requests. |
| Vercel, project settings | `AI_ALLOWED_TENANT_ID` (the SCPNG tenant) and `AI_TOKEN_AUDIENCE` (`api://<client id>,<client id>`), type Config, Production and Preview. Vercel suggested "Secret" for the audience because of the word TOKEN in its name; it is the public app id already in the site's code, so it stays readable. |
| Vercel, project settings | `VITE_IT_REQUEST_NOTIFY_EMAIL`: the shared automation mailbox, type Config, **Production only**, so test deployments do not email it. |
| Vercel, project settings | `GEMINI_API_KEY`: a new key, type Secret, **Production only** for now. Created and entered by the owner, not by Claude. Phase 3 needs it on Preview too. |

## Data and SharePoint changes

- No SharePoint changes.
- Entra and Vercel changes above were made on production on 2026-12-09, with the owner signed in.

## How it was checked

- After the Entra change, the live intranet (signed in as an admin account) got an `AI.Access` token silently, with no prompt. Its claims match what the gateway checks: audience `api://<client id>`, scope `AI.Access`, version 1.0 issuer `https://sts.windows.net/<tenant>/` (accepted by `api/_lib/microsoftToken.ts`), and the SCPNG tenant. The token itself was not copied or logged.
- Vercel lists the new variables with the environments given above.
- After the owner's production redeploy (2026-12-09):
  - `GET /api/ai` without sign-in answers 401 `unauthenticated` (before: 503 `not-configured`), so the tenant and audience settings are read.
  - With the admin account's `AI.Access` token, `GET /api/ai` answers 200 `{ configured: true }` with all six features and provider `gemini`.
  - One short test request (feature `writing`, model `gemini-3.5-flash-lite`, "Reply with the single word OK.") answered 200 "OK" in under a second, no fallback. So the new key works.
  - The live site's script contains the notify address, and no Google key.
- **Not checked:**
  - An IT request email arriving in the mailbox: no request was submitted, because that would add a real item to the list.
  - The AI features themselves through the gateway: the switch is off (Phase 3).
  - Whether the new key is restricted to the Generative Language API in Google Cloud: that is on the owner's side.

## Follow-ups and open items

- Tick **Preview** on `GEMINI_API_KEY` (Vercel may ask for the value again) before the Phase 3 preview test.
- Send one real IT request to confirm the email arrives, then recycle it.
- Phase 3: turn the switch on in a preview deployment and test as a staff member who cannot use AI today.
- Phase 4: remove the direct path and the SharePoint key, then retire the old Gemini key.
- The Vercel connector could not reach the team even after its access link was approved; the settings were made in the Vercel dashboard instead.

## How to undo it

- Entra: remove the authorized client application, disable then delete the `AI.Access` scope, and clear the Application ID URI (only once nothing requests the scope).
- Vercel: delete the variables and redeploy. Without the tenant and audience the gateway answers 503 `not-configured`; without the notify address the form saves requests but sends no email.

## History

- 2026-12-09: Entra scope, authorized client and Vercel settings made; record created.
- 2026-12-09: owner added the new Gemini key and redeployed production; gateway checked on the live site. Status: live, switch off.
