# Time & Attendance office network verification

| | |
|---|---|
| **Date** | 2026-12-02 |
| **Status** | In progress |
| **Programme step** | None |
| **Branch / PR / commits** | `fix/attendance-office-ip-config`, based on cached `main` at `33e5fbb`. PR and merge are pending. |
| **Decisions used** | None |

## Why

Staff reported grey clock-in and clock-out buttons while connected to the office network. The attendance page used a single hard-coded public IPv4 address and showed the same message for an address mismatch and a failed lookup. A stalled lookup had no explicit timeout.

## What changed for users

The attendance page distinguishes an address mismatch, a failed lookup and invalid configuration. It stops checking after eight seconds and retries when the browser reports it is back online. Staff can also select **Recheck Network**. Clock actions require a successful match.

## Technical changes

| Area | Change |
|---|---|
| `src/services/attendanceNetwork.ts` | Validates approved IPv4 addresses and checks the lookup response with a timeout. |
| `src/services/attendanceNetwork.test.ts` | Covers the default and configured allowlists, mismatches, malformed configuration, lookup errors and timeout recovery. |
| `src/pages/TimeAttendance.tsx` | Shows specific verification states, cancels superseded checks and records the matched office IP on successful attendance actions. |
| `.env.example` | Documents `VITE_ATTENDANCE_OFFICE_PUBLIC_IPS` for configuring approved office egress addresses at build time. |
| `docs/modules/time-attendance.md` | Documents the status messages, operational checks and WAN configuration. |

## Data and SharePoint changes

- SharePoint changes are None.
- The project owner added `VITE_ATTENDANCE_OFFICE_PUBLIC_IPS=14.1.81.26` to the Vercel Production environment. The CLI success output was supplied in the support session. This is a temporary recovery configuration because the Starlink IPv4 policy and address exclusivity remain unconfirmed.
- The latest supplied production screenshot still shows the hard-coded Telikom address. The configurable attendance source must be pushed to GitHub and merged into `main` so Vercel builds it with the Production variable.

## How it was checked

- All 11 network verification tests passed with an isolated Vitest configuration. Direct Node smoke checks and a targeted TypeScript check passed.
- Lint reported zero errors and two existing attendance data-loading hook warnings.
- The standard production build could not load the SWC native compiler under the Windows sandbox. The Vite production bundle built successfully with a temporary esbuild JSX configuration, and the attendance page transpiled successfully.
- The workspace-wide TypeScript check reported errors in existing code, including the attendance export dialog.
- The local preview displayed **Office IP address did not match**. The Network rule panel showed an address in the Starlink Papua New Guinea allocation, and the workstation's IPv4 default route used the documented office gateway.
- The FortiGate interface view showed WAN1 with a private DHCP address behind the Starlink router. WAN2 was down with no assigned address, so the interface view provided no second WAN path for the approved public IP.
- A local check with mocked responses confirmed that the observed address fails the default allowlist, passes a test-only exact allowlist entry and does not authorize adjacent addresses.
- Production attendance verification and clock-in or clock-out were not tested. The Starlink IPv4 policy and whether the detected address is dedicated to the office are still unconfirmed.
- Re-ran the 11 network verification tests successfully with an isolated Vitest configuration after the production configuration update. The standard Vitest command still cannot load the SWC native compiler in this Windows sandbox.
- Compared committed attendance source with the live screenshot. Both use the original single-IP implementation and the **Expected IP** label. The working-tree source reads the Vercel variable and uses **Approved IPs**. Production source revision and build logs could not be inspected because the internal terminal cannot resolve the Vercel API and browser control is unavailable.
- The supplied deployment screenshot confirms the Production branch is `main`. Its source commit message matches cached `origin/main` commit `33e5fbb`. The remote branch could not be refreshed, so exact deployment metadata remains unverified.
- Built this release snapshot with a temporary esbuild JSX configuration and `VITE_ATTENDANCE_OFFICE_PUBLIC_IPS=14.1.81.26`. The complete bundle built successfully. The deployed Vite configuration retains its normal SWC plugin and must complete the normal Vercel build before release is live.
- All 11 attendance network tests passed in this snapshot. Targeted lint found zero errors and two existing attendance data-loading hook dependency warnings.
- Checked the generated JavaScript bundle for the configured Starlink IPv4, **Approved IPs** and the network verification messages. All markers were present.
- The prescribed `python3` graph refresh could not start through the Windows application alias. A retry in the source snapshot with the installed Python executable began AST extraction but was stopped after reporting 100 of 742 source files. Graph refresh remains incomplete.

## Follow-ups and open items

- Push this branch to GitHub, review and merge it into `main`, and verify the automatic Vercel Production build succeeds. Verify **Approved IPs** shows the configured Starlink address, **Detected IP** matches and the page reports **Office network verified**. A real clock-in or clock-out write remains untested.
- Complete the graph refresh when the Python environment permits.
- Confirm the Starlink service line's IPv4 policy and office WAN address. A dynamic address may change, and a shared CGNAT address can also authorize devices outside the office under the current client-side IP rule.

## How to undo it

- Revert the change and redeploy the previous frontend. To restore the default office address while keeping the new diagnostics, remove `VITE_ATTENDANCE_OFFICE_PUBLIC_IPS`, rebuild and redeploy.

## History

- 2026-12-02 — Record created.
- 2026-12-02 - Production variable creation confirmed from the owner's CLI output. Live screenshot still shows the original hard-coded address. Configurable source is pending deployment, and all 11 network verification tests passed again.
- 2026-12-02 - Prepared this release snapshot from cached `main` at `33e5fbb`. Attendance tests, targeted lint and the alternate-compiler production bundle completed. Deployment is pending because the internal terminal cannot reach Vercel.
- 2026-12-02 - Source comparison confirmed that, outside graph output, only the attendance page, support guide and environment example differ among the base commit's existing files. An internal CLI production deployment attempt failed while loading the Vercel user with `fetch failed`. No successful deployment was confirmed.
- 2026-12-02 - Corrected the release plan to follow the established GitHub-to-Vercel workflow. Prepared the isolated `fix/attendance-office-ip-config` branch from `33e5fbb`. Publishing to GitHub and merging into `main` are the release steps.
- 2026-12-02 - Committed the source fix locally. The attempt to push the branch to GitHub failed with `getaddrinfo() thread failed to start`. Publishing, review, merge and the automatic Vercel deployment remain pending.
