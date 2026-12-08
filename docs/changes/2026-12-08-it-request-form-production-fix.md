# IT request form: make submissions work and track them

| | |
|---|---|
| **Date** | 2026-12-08 |
| **Status** | In progress (code ready on branch, not merged; SharePoint list not yet created) |
| **Programme step** | None |
| **Branch / PR / commits** | `fix/it-request-form` (from `main` at 7a7fead), not yet committed |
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

Needed on production, by a site owner, **after the owner confirms**. Not done yet:

1. Create `IT_Request_Access_List` with the columns above (TestGround > Setup IT Request Access List, or `ensureItRequestList`).
2. Give all staff Contribute on that list only, with item-level security (each person reads and edits only their own rows), as in [SharePoint staff write permissions](../guides/sharepoint-staff-write-permissions.md). Without this, read-only staff get "isn't allowed to send IT requests".
3. Submit one clearly labelled test request through the live page, check it in the list and under My Applications, then delete it.

## How it was checked

- `npx vitest run` on the new tests: 21 passed. The full vitest run has 21 failing files that are all pre-existing and unrelated (`.cjs`/`.mjs` strategy and CSV tests that CI runs under Node).
- `node scripts/run-strategy-tests.mjs`: fail 0. `node scripts/check-typescript-baseline.mjs`: no new diagnostics, 11 baseline diagnostics resolved. `npm run build`: succeeded.
- ESLint on the changed files: only the 4 existing `no-explicit-any` errors in `FormRenderer.tsx` props, unchanged by this work.
- Browser (local dev server on `main` + this change, signed in as an IT officer account):
  - Production code first: confirmed the blank Paper Form, the 50% bar on a complete form, and no Supabase session. Pressing Submit against production was blocked by the session's safety rules, so the "contact information" failure was confirmed by reading the code and the missing session, not by seeing the message.
  - Fixed code: Access and Equipment paths show the right sections and reach 100%; dates appear only for Equipment; Paper Form shows requester and answers; My Applications shows "not set up yet" (correct, since the list does not exist).
  - **AI:** Improve with AI on the Details box worked on this branch, on `main`, and on the fixed build: Fix grammar, Polish wording and Expand into a description each returned three rewrites (1.5-7 s, Google Gemini); applying one replaced the text.
- **Not checked:** an actual save (needs the list); a read-only staff account; the live site www.scpngintranet.com itself.

## Follow-ups and open items

- Create the list and set its permissions (above), then do the test submission.
- **IT Unit email address.** The owner chose a shared IT mailbox and will supply the address later. Add it as `VITE_IT_REQUEST_NOTIFY_EMAIL` in the Vercel project's environment variables and redeploy; until then nobody is emailed about new requests.
- The requester is not emailed when the IT Unit changes the status (they see it under My Applications).

## How to undo it

Revert the commit(s) on `fix/it-request-form` (or the merge commit). The new list, if created, can stay; nothing else reads it. To remove it, delete `IT_Request_Access_List` in SharePoint (goes to the site recycle bin).

## History

- 2026-12-08: review, fixes and record written on branch `fix/it-request-form`.
