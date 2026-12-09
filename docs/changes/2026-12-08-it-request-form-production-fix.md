# IT request form: make submissions work and track them

| | |
|---|---|
| **Date** | 2026-12-08 |
| **Status** | Live on production (2026-12-08). Email to the IT Unit's shared mailbox on since 2026-12-09. |
| **Programme step** | None |
| **Branch / PR / commits** | `fix/it-request-form`, PR #31, merge commit 3bf8638; record update on `docs/it-request-record-live` |
| **Decisions used** | Owner, 2026-12-08: new requests are emailed to a shared IT mailbox; the address is a build setting, supplied later. |

## Why

The owner asked for the IT Equipment & Access Request form to be checked end to end, front end and back end, and for its AI assistance to be tested. A review against production found that **no IT request could ever be sent**:

1. **The SharePoint list does not exist.** The form saves to `IT_Request_Access_List` on `/sites/scpngintranet`. A read-only Graph check of all 147 lists on 2026-12-08 found no such list.
2. **The form could not identify the person.** It looked the requester up through the old Supabase session (`useSupabaseAuth`). Staff sign in with Microsoft only and have no Supabase session (checked: no `sb-*-auth-token` in the browser), so every submit stopped with "Could not find your contact information".
3. **The payload did not match any schema.** The page sent raw form keys (`priority`, `requestAccessType`, `Job_x0020_Title`...), while the TestGround setup button would have created different columns (`StaffName`, `Systems`, `Notes`...). Even with a list, Graph would have rejected the row.

Other defects found on the way:
- The completion bar counted required questions from both the Equipment and Access sections, so it stopped at 50-75% on a complete form.
- The Paper Form tab was always blank (its data was captured once when the page loaded).
- Section switching was hard-coded for this one form inside the shared `FormRenderer`.
- My Applications said "Feature coming soon", so staff had no way to see what happened to a request.
- Failures showed a generic message.

## What changed for users

- Submitting sends the request to the IT Unit's list and shows "IT request #N sent to the IT Unit".
- If something goes wrong, the message says what: list not set up, no permission, SharePoint busy, offline, or sign-in expired. The answers stay on the page.
- Only the Equipment or the Access section appears, depending on the request type, and the completion bar reaches 100%.
- Paper Form shows the requester and the answers as typed, in readable words.
- **My Applications** lists the person's requests with status and IT notes.
- The IT Unit can be emailed each new request from the requester's Outlook, once its address is set (`VITE_IT_REQUEST_NOTIFY_EMAIL`). Until then no email is sent.
- Version shown on the form: 1.1.

## Technical changes

| Area | Change |
|---|---|
| `src/modules/it-request/config.ts` (new) | List name, column definitions, answer labels, statuses (Submitted, In Progress, Completed, Declined). |
| `src/modules/it-request/fields.ts` (new) | `buildItRequestFields()`: maps answers to the row, sends only the chosen type's answers, readable labels, dates at midday UTC, plain-language input checks. |
| `src/modules/it-request/itRequestService.ts` (new) | `submitItRequest`, `listMyItRequests`, admin `ensureItRequestList` (create list or add missing columns). Staff-facing code never creates the list. |
| `src/modules/it-request/notify.ts` (new) | Email to the IT Unit through Graph `/me/sendMail` (permission the app already requests); recipients from `VITE_IT_REQUEST_NOTIFY_EMAIL`; a failed email never undoes the saved request. |
| `.env.example` | Documents `VITE_IT_REQUEST_NOTIFY_EMAIL`. |
| `src/modules/it-request/saveErrors.ts` (new) | `describeItRequestError()`, modelled on the Christmas form's helper. |
| `src/components/forms/ITRequestPage.tsx` | Requester from the Microsoft sign-in (`useGraphProfile`, MSAL account fallback) instead of Supabase; new save path; live paper data; My Applications. |
| `src/components/forms/ITRequestPaper.tsx` | Labels instead of raw values, requester block, live data, office-use box. |
| `src/components/forms/MyITRequests.tsx` (new) | My Applications tab (React Query, refresh, not-set-up / error / empty states). |
| `src/components/forms/formVisibility.ts` (new) | Shared field and section visibility and completion percentage. |
| `src/components/forms/FormRenderer.tsx` | Uses section `showWhen` instead of the hard-coded IT logic; returns to the first step when the set of sections changes. Other forms have no section rules, so they behave as before. |
| `src/components/forms/FormLayoutWrapper.tsx` | Completion bar counts only visible required questions (affects every form; hidden questions no longer hold the bar down). |
| `src/types/forms.ts` | `FormCondition` type; optional `showWhen` on `FormSection`. |
| `src/config/formTemplates.ts` | IT template: section `showWhen`, Details hint, version 1.1. |
| `src/services/sharePointListSetupService.ts` | `setupITRequestList()` now calls `ensureItRequestList()` (correct columns, safe to re-run). |
| `src/pages/TestGround.tsx` | IT test submit uses the same mapping and save path as the live form; table reads the new columns. |
| Tests | `fields.test.ts`, `saveErrors.test.ts`, `notify.test.ts`, `formVisibility.test.ts` (21 tests). |
| Docs | `docs/modules/it-request-form-sharepoint.md` rewritten; `docs/modules/forms-system.md` notes section rules. |

## Data and SharePoint changes

Done on production on 2026-12-08 by an IT officer account that owns the site, after the owner approved:

1. **Created `IT_Request_Access_List`** with the 18 columns above by running `ensureItRequestList` from the intranet code (the account's app role does not open TestGround). A second run added nothing, so the setup is repeatable. RequesterEmail is indexed. Address: `/sites/scpngintranet/Lists/IT_Request_Access_List`.
2. **Set its own permissions**, as in [SharePoint staff write permissions](../guides/sharepoint-staff-write-permissions.md):
   - Stopped inheriting (the site's permissions were copied, so nobody lost access).
   - Gave *Everyone except external users* (site user 8, checked first) **Contribute**.
   - Set item-level security: ReadSecurity 2 and WriteSecurity 2, so each person reads and edits only their own requests. Owners and Members still see every row.
3. **Test request:** one request marked "TEST ONLY" was sent through www.scpngintranet.com, checked, then moved to the site recycle bin. The list is empty.

## How it was checked

- `npx vitest run` on the new tests: 21 passed. The full vitest run has 21 failing files that are all pre-existing and unrelated (`.cjs`/`.mjs` strategy and CSV tests that CI runs under Node).
- `node scripts/run-strategy-tests.mjs`: fail 0. `node scripts/check-typescript-baseline.mjs`: no new diagnostics, 11 baseline diagnostics resolved. `npm run build`: succeeded.
- ESLint on the changed files: only the 4 existing `no-explicit-any` errors in `FormRenderer.tsx` props, unchanged by this work.
- Browser (local dev server on `main` + this change, signed in as an IT officer account):
  - Production code first: confirmed the blank Paper Form, the 50% bar on a complete form, and no Supabase session. Pressing Submit against production was blocked by the session's safety rules, so the "contact information" failure was confirmed by reading the code and the missing session, not by seeing the message.
  - Fixed code: Access and Equipment paths show the right sections and reach 100%; dates appear only for Equipment; Paper Form shows requester and answers; My Applications shows "not set up yet" (correct, since the list does not exist).
  - **AI:** Improve with AI on the Details box worked on this branch, on `main`, and on the fixed build: Fix grammar, Polish wording and Expand into a description each returned three rewrites (1.5-7 s, Google Gemini); applying one replaced the text.
- **Production, 2026-12-08, after the deploy of PR #31:**
  - The live form showed version 1.1. A test Access request (Low, Other) saved as **#1**, with the message "IT request #1 sent to the IT Unit".
  - My Applications then listed #1 as Submitted.
  - The SharePoint row had readable labels, no equipment fields, status Submitted, and the requester's email, job title, unit and division from the sign-in.
  - The row was then moved to the recycle bin.
- **Permissions:** effective-permission checks for two staff who are read-only on the site: before, they could not add items anywhere on the site; on this list they can now view, add and edit (their own items).
- **Not checked:**
  - A submit made by a read-only staff member themselves. Their permissions were checked, but nobody in that group has sent a request yet.
  - The email to the IT Unit, because its address is not set.
  - The Feedback button covers Submit on narrow screens (about 450 px wide, such as phones). This is not new; it is listed under follow-ups.

## Follow-ups and open items

- **IT Unit email address.** Done 2026-12-09: the shared automation mailbox is set as `VITE_IT_REQUEST_NOTIFY_EMAIL` (Production only) and production was redeployed. The live script carries the address; no test request has been sent yet to confirm one arrives. See the [Phase 0 record](2026-12-09-ai-gateway-phase0-setup.md).
- The requester is not emailed when the IT Unit changes the status (they see it under My Applications).
- On narrow screens (phones), the site-wide floating **Feedback** button sits over the form's **Submit** button, so the click goes to Feedback. This is not caused by this change and affects every form; fix separately.

## How to undo it

Revert the commit(s) on `fix/it-request-form` (or the merge commit). The new list, if created, can stay; nothing else reads it. To remove it, delete `IT_Request_Access_List` in SharePoint (goes to the site recycle bin).

## History

- 2026-12-08: review, fixes and record written on branch `fix/it-request-form`.
- 2026-12-08: owner chose a shared IT mailbox for new-request emails (address to follow); email step added.
- 2026-12-08: PR #31 merged to `main` (3bf8638); Vercel production deploy succeeded.
- 2026-12-08: `IT_Request_Access_List` created on production, its permissions set, and one test request sent, checked and recycled. Status: live.
- 2026-12-09: notify address set in Vercel (Production) and production redeployed; emails on.
