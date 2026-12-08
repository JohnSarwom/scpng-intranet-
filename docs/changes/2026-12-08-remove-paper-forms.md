# Forms: remove the Paper Form tab

| | |
|---|---|
| **Date** | 2026-12-08 |
| **Status** | Live on production (2026-12-08) |
| **Programme step** | None |
| **Branch / PR / commits** | `fix/remove-paper-forms`, PR #33, commit 21d71f3, merge commit d487ef3 |
| **Decisions used** | Owner, 2026-12-08: remove the paper format from all forms. |

## Why

The owner asked for the paper format to be removed from every form. Each form under **Forms** had a **Paper Form** tab that showed a printable mock-up of the form next to the digital one. Staff fill in and send forms digitally, so the tab added a second, unused way to view the form.

## What changed for users

- The **Paper Form** tab is gone from the IT Equipment & Access Request, Leave Application, Asset Request and Training Request forms. Each now shows **Digital Form** and **My Applications** only.
- Website Feedback already hid the tab; it looks the same.
- **Kept:** the Leave Application's **Print Form** button on a submitted application (under My Applications). It prints the official leave form of a real application for HR's records, rather than offering a second way to fill the form in.

## Technical changes

| Area | Change |
|---|---|
| `src/components/forms/FormLayoutWrapper.tsx` | Removed the `paper` view, the `paperContent` and `showPaperTab` props, the Paper Form tab and its panel. `FormLayoutView` now has only the digital and tracking views. |
| `src/components/forms/ITRequestPage.tsx` | Removed the paper view and the live form values it used. |
| `src/components/forms/LeaveApplicationPage.tsx`, `AssetRequestPage.tsx`, `TrainingRequestPage.tsx`, `WebsiteFeedbackPage.tsx` | Removed `paperContent` (and `showPaperTab`). |
| `src/components/forms/GenericPaperForm.tsx`, `ITRequestPaper.tsx`, `LeaveApplicationPaper.tsx` | Deleted; nothing else used them. |
| `docs/modules/it-request-form-sharepoint.md` | Removed the Paper Form tab and its file from the module doc. |

## Data and SharePoint changes

None.

## How it was checked

- `node scripts/check-typescript-baseline.mjs`: no new diagnostics. `node scripts/run-strategy-tests.mjs`: 156 pass, 0 fail. Form and IT request tests: 21 passed. `npm run build`: succeeded.
- ESLint on the changed pages: 11 errors, the same 11 as on `main` before the change (none new).
- Browser (local dev server, signed in as an IT officer account):
  - IT request, Leave, Asset and Training forms each show only Digital Form and My Applications.
  - Website Feedback shows no tabs, as before.
  - The Leave form's My Applications tab still loads.
- **Live site, after the deploy of PR #33:** the IT request, Leave, Asset and Training forms each show only Digital Form and My Applications.
- **Not checked:** printing a submitted leave application (this change does not touch it).

## Follow-ups and open items

- `docs/modules/leave-application/LeaveApplicationPaper.md` and `LeaveApplicationPage.md` are old code snapshots that already differed from the code. They still mention the paper form; they are left as history.

## How to undo it

Revert the commit on `fix/remove-paper-forms` (or its merge commit). That restores the tab and the three paper components.

## History

- 2026-12-08: change made and record written on branch `fix/remove-paper-forms`.
- 2026-12-08: PR #33 merged to `main` (d487ef3); Vercel production deploy succeeded; checked on the live site. Status: live.
