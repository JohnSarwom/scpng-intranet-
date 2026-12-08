# IT Equipment & Access Request form

Staff ask the IT Unit for equipment (laptop, monitor, UPS...) or access (password resets, Wi-Fi, software installation) from **Forms > Information Technology > IT Equipment & Access Request Form** (`/forms/fill/it-equipment-access-request`). Each request becomes one row in a SharePoint list that the IT Unit works from.

Last updated 2026-12-08 ([change record](../changes/2026-12-08-it-request-form-production-fix.md)).

## What staff see

1. **Request Information**: priority (Low / Medium / High / Urgent) and request type (Equipment / Access / Other; "Other" asks them to specify).
2. **Equipment Request** *or* **Access Request**: only the section for the chosen type is shown. Ticking "Other" asks for details.
3. **Request / Access Details**: a free-text description (with the **Improve with AI** button), plus start date, return date and duration for equipment requests.

The completion bar counts only the questions currently on screen, so it reaches 100%. Answers are saved as a draft on the computer every few seconds and when **Save Draft** is pressed; a successful submit clears the draft.

- **Paper Form** tab: a printable copy filled in live from the answers, with the requester's name, email, position and unit.
- **My Applications** tab: the person's own requests with reference number, date, priority, **status** and any **IT notes**.

The requester is taken from the Microsoft sign-in (`useGraphProfile`, names from the staff roster), not typed in.

## SharePoint list

Site `/sites/scpngintranet`, list **`IT_Request_Access_List`**. Definition: `src/modules/it-request/config.ts`.

| Column | Type | Filled by |
|---|---|---|
| Title | text | `<Request type> - <Name>` |
| RequesterName, RequesterEmail (indexed), JobTitle, Unit, Division | text | Form, from the sign-in |
| Priority | choice: Low, Medium, High, Urgent | Form |
| RequestType | choice: Equipment Request, Access Request, Other | Form |
| OtherRequestType | text | Form, type Other only |
| Equipment, OtherEquipment | note, text | Form, Equipment only (readable labels, comma-separated) |
| AccessNeeded, OtherAccess | note, text | Form, Access only |
| Details | note | Form |
| StartDate, ReturnDate | date only | Form, Equipment only (stored at midday UTC) |
| Duration | text | Form, Equipment only |
| Status | choice: Submitted, In Progress, Completed, Declined (default Submitted) | Form sets Submitted; **IT Unit updates** |
| ITNotes | note | **IT Unit** (shown to the requester) |

The SharePoint item ID is the reference number staff see (`#12`).

### Setting the list up (admin)

Done on production on 2026-12-08: the list exists with its own permissions as below. The steps are kept here in case it has to be rebuilt.

- **TestGround > IT Request Form Test Ground > Setup IT Request Access List** runs `ensureItRequestList()`: creates the list if it is missing and adds any missing columns. Safe to re-run.
- **Permissions:** most staff are read-only on the site, so the list needs its own permissions or their submits fail with 403. Follow [SharePoint staff write permissions](../guides/sharepoint-staff-write-permissions.md): break inheritance, give *Everyone except external users* **Contribute**, and set item-level security (Read: own items; Create/Edit: own items). The IT Unit (Owners/Members) still sees and edits every row.

### Email to the IT Unit

When a request is saved, the intranet emails it from the requester's own Outlook (Graph `/me/sendMail`, the `Mail.Send` permission the app already has) to the address in the build setting **`VITE_IT_REQUEST_NOTIFY_EMAIL`** (one address, or several separated by commas). The email lists the answers, links to the item in SharePoint, and is marked important for High and Urgent requests. Replying reaches the requester.

- The setting is read at build time: add it in the Vercel project's environment variables, then redeploy.
- If it is empty, no email is sent and the IT Unit works from the list.
- If the email fails, the request is still saved and the requester still sees it; the failure is only logged in the browser console.

### Working the requests (IT Unit)

Open the list in SharePoint, set **Status** as work progresses and write anything the requester should know in **IT notes**. The requester sees both under My Applications.

## Code

| File | Role |
|---|---|
| `src/components/forms/ITRequestPage.tsx` | Page: identity, submit, draft, tabs |
| `src/components/forms/ITRequestPaper.tsx` | Printable view |
| `src/components/forms/MyITRequests.tsx` | My Applications tab |
| `src/modules/it-request/config.ts` | List name, columns, answer labels, statuses |
| `src/modules/it-request/fields.ts` | Answers to SharePoint row (only the chosen type's answers are sent) |
| `src/modules/it-request/itRequestService.ts` | Submit, list own requests, admin `ensureItRequestList` |
| `src/modules/it-request/notify.ts` | Email to the IT Unit (`VITE_IT_REQUEST_NOTIFY_EMAIL`) |
| `src/modules/it-request/saveErrors.ts` | Plain-language failure messages (list not set up, no permission, busy, offline, expired sign-in) |
| `src/config/formTemplates.ts` (`itRequestTemplate`) | Questions; sections use `showWhen` |
| `src/components/forms/formVisibility.ts` | Section and field visibility, completion percentage (shared by all forms) |

## AI assistance

The Details box has the shared **Improve with AI** button (`AiImproveButton`, used by every form textarea): Polish wording, Fix grammar, Expand into a description. It sends only the box's text, offers three rewrites, and the person chooses one (Undo is offered). It is hidden when no AI key is configured or the admin switches it off (Admin > API Management). Checked working on 2026-12-08.

## Not done yet

- The IT Unit's email address is not set yet: until `VITE_IT_REQUEST_NOTIFY_EMAIL` is added in Vercel and the site redeployed, nobody is emailed about new requests.
- The requester is not emailed when the IT Unit changes the status; they see it under My Applications.
