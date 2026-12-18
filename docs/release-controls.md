# Release controls

Open **Admin → System → Release controls** at `/releases`. Check the environment and current revision before making a change. Decisions are scoped to the deployment's database. Each feature can have its own audience and schedule. Use separate databases for staging and production. The first deployment starts at revision 0 with no pauses, preserving the existing configuration.

## Pre-release checklist

1. Check **Setup needed**. **Allowed** means the release policy permits an action. Provider credentials, deployment settings, user permissions and classroom rules still apply. Setup indicators are configuration hints. They cannot verify external services.
2. Review each feature below. Before pausing social sign-in, verify an alternative sign-in method for accounts that rely on that provider. Before pausing whiteboard editing, allow teachers to save their work.
3. A super admin selects **Pause**, **Allow** or **Rollout**, reviews the effect, supplies a reason of 5–400 characters and confirms. Keep credentials and customer information out of reasons. Admins with `admin:releases:read` can inspect the list and history.
4. Verify the new revision and test the affected action in a fresh session. Refresh the list if another operator changed it or the outcome is uncertain. A stale revision is rejected with HTTP 409.
5. Use **Undo last change** to reverse the latest decision. To reverse an earlier change, review the current state of that feature and make a new decision. Both paths create a new audited revision. Re-enabling a feature cannot reverse actions already completed.

## Plan a release

1. Select **Rollout** beside a feature. Choose **Allow** or **Pause**. A pause stops the feature for everyone, including beta accounts. **Allow** retains the configured audience and dependencies. To open a feature to all visitors, choose **Everyone** and review its dependencies.
2. Choose **Signed-in accounts**, **Students**, **Teachers**, **Administrators** or **Beta accounts only** for a limited release. Anyone without an authenticated session is excluded from these audiences. Student registration and Google and Apple sign-in are global because they start before authentication. Public search indexing uses the guest decision.
3. Choose a whole percentage from 1 to 100 for a role or signed-in audience. Each feature and immutable account ID has a stable bucket. Expanding 10% to 25% retains the first group. Small groups can differ from the requested percentage. A user with multiple roles qualifies if any verified role matches.
4. Use an exact email address to add up to 100 active beta accounts per feature. Invitations are stored by account ID and bypass role and percentage selection only. An invitation cannot grant a teacher role, override a pause or bypass enrollment, dependencies or payment checks. **Beta accounts only** excludes everyone else. Remove inactive accounts before saving edits.
5. Optionally require other features. All prerequisites must allow the same account. The whiteboard assistant always requires the whiteboard. Circular dependencies are rejected, including chains crossing planned rules. Pausing a prerequisite preserves the dependent rule so access can resume automatically. A provider's setup state is separate from release eligibility.
6. Choose **Apply now** or **Schedule**. The picker shows the administrator's local time zone. A scheduled change takes effect at its start, with an optional end that restores the previous rule. Without an end the change continues. Each feature supports one pending or active window. Saving a replacement supersedes it. **Cancel schedule** restores the underlying rule. **Undo last change** restores the complete prior policy and original schedule, evaluated at the current time.
7. Verify the feature with **Check access** using the exact email address of a test account. The result describes saved release eligibility only. Confirm actual operation with that account before widening access.

The API stores UTC instants in the same transaction as the audited decision. Nodes evaluate the policy at request time, including after a restart. A clock transition needs no background job and creates no additional revision. Keep application clocks synchronized. A decision already in progress is not recalled. Open pages refresh their eligibility within the normal polling interval. A paused route may need reopening. Use the scheduled and limited-audience filters to review the next release.

**Privacy.** Public and signed-in release responses contain no account lists, roles, reasons or targeting percentages. Exact account lookup via `POST /api/v1/admin/releases/account` requires a super admin. Staff with release read access receive the rules with beta IDs and account addresses omitted. Keep personal information out of audit reasons.

## Effect of each pause

| Feature | Effect |
| --- | --- |
| Student registration | Blocks new student accounts including first-time social registration. Existing accounts can sign in. |
| Teacher applications | Blocks new submissions and verification or introduction uploads. Staff can review existing submissions. |
| Teacher discovery | Pauses public search, profile and guide pages and public teacher booking entry. Existing order history remains available. |
| Google sign-in | Pauses Google sign-in and linking on web and desktop. Existing sessions continue. |
| Apple sign-in | Pauses Apple sign-in and linking on web and desktop. Existing sessions continue. |
| Live classes | Prevents new starts. Teachers and students can return to ongoing sessions. |
| Live whiteboard | Pauses entry to the standalone board, collaborative edits, new checkpoints and interactive activities. Saved work remains accessible. |
| Whiteboard assistant | Pauses generation of explanations and quiz drafts, including the local fallback. |
| Class recording | Prevents new manual and automatic recordings. Active recordings can stop and existing recordings can finish uploading and play back. |
| Online bookings | Blocks new availability slots and reservations. Existing orders and their payment lifecycle remain accessible. |
| Online payments | Blocks new paid reservations and new checkout sessions. Already issued provider links can still settle. Webhooks, reconciliation, invoices and refunds continue. |
| Teacher payouts | Pauses new payout requests and onboarding. Operations can service pending transfers. |
| Teacher promotions | Pauses new promotion requests, orders and checkouts. Existing campaigns and financial history remain available. |
| Currency conversion | Pauses estimated conversions and display preference changes. Original charges, teacher pricing currencies and invoices remain unchanged. |
| Desktop downloads | Removes installer listings from the public catalogue. Existing file URLs and installed app update channels remain available. |

## Operation and verification

- The browser reads `GET /api/v1/releases` on startup, when a tab becomes visible and every 30 seconds while visible. The response includes the revision, excluded keys for that visitor and, near an upcoming schedule boundary, a refresh delay. The client also refreshes when the signed-in account changes. Reload to refresh an already open page or provider list. Offline clients may show the last known state.
- The backend checks protected operations independently of the client. HTTP operations that are paused return 503 or an unavailable catalogue. High-frequency board messages share a snapshot for up to two seconds. Redis sends an invalidation on each change. A pause does not revoke data already delivered or cancel work already in flight.
- Discovery pages return 503 with a noindex directive during a pause. The sitemap refreshes within five minutes plus downstream cache time. The monitor requires explicit pause markers on all three discovery hubs before accepting a missing directory.
- The authenticated `GET /api/v1/admin/releases` returns the latest 50 changes. `POST /api/v1/admin/releases` writes the next unique revision and audit entry through the existing MongoDB transaction and audit outbox. The `release_revisions` collection needs a transaction-capable replica set. Include it in normal database backups. A restore can rewind release decisions, so verify the list before reopening traffic.
- Run `npm run build:admin-ci`, start the isolated services with `node scripts/admin-ci-services.cjs up`, then run `npm run test:releases`, `npm run test:seo:monitor` and `npm run test:seo`. Stop those test services with `node scripts/admin-ci-services.cjs down`. The release suite uses headless Chromium, Firefox and WebKit, local test accounts, MongoDB, Redis and a simulated payment provider. CI retains screenshots and failure traces.
