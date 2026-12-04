# P0 release readiness

Updated: 30 November 2026. Repository checks and environment acceptance are separate gates. A green local or CI run does not approve a production launch.

| P0 area | Repository work | Evidence still required from the deployment |
| --- | --- | --- |
| Classroom | Headless paid learner/teacher journey against the real backend, MongoDB, Redis and SFU; camera frames, shared whiteboard video, offline reconnect, actual audio/video recording, authorized playback and private post-class Q&A. | Approved staging ingress and accounts; public TURN/media ports, real device/browser coverage, ingress reconnect/drain and measured classroom capacity on the target hardware. |
| Payments and email | Existing signed Stripe webhook/refund and authorization regressions remain in the gate. Added repeatable production ledger index provisioning and real invoice/PDF/local SMTP retry acceptance. The classroom journey pays through the synthetic test gateway. | Stripe test merchant credentials and deployed endpoint signing secrets; hosted Checkout/webhook/refund proof; authorized external QA email; approved issuer, tax and published legal policies. Production activation remains separate. |
| Recovery and monitoring | Production backup/restore scripts exercised with age encryption, a fresh isolated database, documents/indexes/empty collections and six artifact directories. Wrong-key and corrupt-checksum restores must fail before writes. Production Prometheus rules are checked for firing/resolution, followed by actual Alertmanager firing/resolved delivery to an isolated receiver. | Restore from a target-environment backup with separately retained keys, real RPO/RTO, approved retention, actual configured receiver delivery and measured deployment capacity. |
| Product CI | `.github/workflows/admin.yml` builds shared packages and all portals, runs every backend/frontend/admin unit test, real admin/payment integration and headless admin plus classroom/calendar/invoice acceptance. Artifacts and service logs are retained on failures. | A green hosted run for the release commit, branch/release policy and deployment-specific acceptance above. |

## Repeatable local checks

Use Node 22.22.3, Docker, FFmpeg/FFprobe and the locked dependencies. These commands create only synthetic local fixtures. The P0 service helper owns MongoDB on `127.0.0.1:27028` and Redis on `127.0.0.1:6394`; it refuses to replace an existing named container. Browser tests use only the `whiteboard_acceptance` database and Redis database 15.

```sh
npm ci
npx playwright install --with-deps chromium webkit
npm run build:admin-ci
npm run build:p0:classroom
export CHROME_BIN="$(node -p "require('playwright').chromium.executablePath()")"
npm run test:admin:unit
npm run test:p0:frontend
npm run test:p0:backend
npm run test:p0:operations
node scripts/admin-ci-services.cjs up
npm run test:admin:integration
npm run test:admin:browser
node scripts/admin-ci-services.cjs down
node scripts/p0-ci-services.cjs up
npm run test:p0:setup
npm run test:p0:browser
npm run test:p0:whiteboard
node scripts/p0-ci-services.cjs down
```

Always run both service helpers' `down` commands after failures. Run browser suites sequentially. The synthetic classroom runner explicitly disables real Stripe credentials and uses a local SMTP sink when email is tested.

Reports are ignored working artifacts under `reports/p0/` and `test-results/p0/`: `learning-journey.json`, actual classroom/Q&A screenshots, a playable recording, `operations.json`, JUnit/HTML reports and failure traces. CI also uploads the existing admin evidence for seven days.

Local verification on 26 November: all 66 backend suites (770 tests), all 231 frontend tests, payment index provisioning and the encrypted restore/monitoring drill passed. All three browser journeys passed together (2.8 minutes): paid classroom, calendar/enrollment/timezones/reminders, and invoice/PDF/local SMTP failure/retry with two backend processes. The classroom evidence includes received whiteboard ink, an actual 7.1-second recording with audio and video, authorized playback, reconnect and private Q&A.

## Whiteboard redesign regression gate

The 30 November pass restores slide insertion before/after the current page in the slide manager and reserves a usable teacher canvas below wrapped phone toolbars. Text and equation editors accept Ctrl/Cmd+Enter, retain Shift+Enter for multiline entry, and leave Enter/Space available for native toolbar button activation when objects are selected. Regression tests exercise the rendered controls, popup focus restoration and canvas bitmap sizing after toolbar/viewport changes.

`npm run test:p0:whiteboard` runs the two existing real classroom acceptance scenarios plus tablet touch acceptance against isolated MongoDB, Redis, the backend and SFU. It covers teacher/student synchronization, permissions, student attempt retention/clearing/PDF download, reconnects, checkpoint and previous-board restore, large boards, wheel pan and cursor zoom, emulated pen pressure and two-finger pinch, drawing/math tools, clipboard, image/PDF imports, export, presentation and phone/tablet controls. It runs in Product and admin CI after paid-learning acceptance. Reports, screenshots and service evidence are kept under `reports/p0-whiteboard/` and `test-results/p0-whiteboard/`.

The test dependency is pinned to Playwright 1.61.1, which includes the [upstream fix for tracing live WebSocket streams](https://github.com/microsoft/playwright/pull/41398). Failure traces remain enabled; the streaming classroom acceptance exercises trace finalization during context teardown.

The decoded-video fixture explicitly selects a known pen width through the UI so media legibility checks remain independent of toolbar defaults. Its received-ink threshold is retained. Classroom fixtures use unique batch names so repeated runs respect the real teacher/name/year uniqueness index.

Pen pressure is Chromium input emulation; palm rejection has component regression coverage. Physical pen pressure, palm rejection, touch gestures and device latency still require actual tablet/stylus acceptance. Theme screenshots preview the actual CSS palettes without changing the saved account preference. Local acceptance does not establish production network or device support.

The admin build resolves shared recovery-form router imports to its own Angular router instance, with a fallback for hoisted installations. This keeps the public recovery routes and their login links attached to the existing admin providers. A focused route test covers unauthenticated rendering; real recovery acceptance covers student, teacher, admin and social-only accounts in Chromium, Firefox and WebKit.

Local verification on 30 November: 247 frontend tests, 895 backend tests (78 suites), 13 admin unit tests, 76 admin integration checks and 14 Chromium/WebKit admin browser scenarios passed. All three paid-learning/calendar/invoice journeys and all three whiteboard scenarios passed. All three browser recovery journeys also passed. The whiteboard evidence includes a visible 300 px teacher phone canvas, synchronized phone drawing, emulated pressure samples and two-finger pinch, with trace finalization enabled. Production frontend compilation, public contract drift and release inventory checks also passed.

## Deployment configuration inventory

```sh
npm run verify:p0:launch -- --env-file /approved/path/staging.env
```

This inventories the supplied file and selected secret-file references without printing secret values, sending mail, taking payments or connecting to staging. Exit 2 means required configuration is missing; exit 0 means the inventory is configured, not that production is ready. `productionReady` remains false because environment proof cannot be inferred from configuration.

Supply `STAGING_BASE_URL`, `NODE_A_URL`, operator and QA account access through the approved secret store; Stripe **test** credentials and the signing secret for each deployed endpoint; SMTP plus `P0_QA_EMAIL`; approved issuer/tax/legal content referenced by `P0_BUSINESS_APPROVAL_REF`, `BOOKING_TAX_RATE_BPS` and `BOOKING_TAX_NOTE`; backup encryption recipient and separately retained identity; and the approved alert receiver. Do not put credentials in a ticket, report or chat.

The staging preflight now unwraps the API response envelope correctly and labels its scope `server-preflight-only`. It always reports `controlledRolloutReady: false`; missing authenticated TURN proof exits 2. Run the existing staging browser/TURN and load/drain suites with approved environment access, then attach their actual reports. Local results do not measure deployment RPO/RTO or establish a supported class size.

## Recovery preflight

The recovery scripts now validate complete bundles and artifact destinations before database writes, explicitly remap the source namespace into an empty restore database, and publish only completed backup files. Python 3 and `mongosh` are required by the recovery preflight. Version 1 bundles need an explicit `RESTORE_SOURCE_DATABASE`; new version 2 manifests include it. See [operational recovery proof and limits](production-operations.md#recovery-proof-and-its-limits) for the commands, compatibility details and deployment evidence still required.

## Payment index deployment step

After the backend is built, run `npm run setup:payments` with the reviewed database's `MONGODB_URI` or `MONGODB_URI_FILE`. A remote database also requires `-- --allow-remote`. The command creates missing ledger/idempotency/payout collections and indexes without deleting or rewriting existing records. Duplicate existing records cause index creation to fail; investigate them instead of removing the uniqueness constraint. Production disables automatic index creation, so this is an explicit deployment prerequisite.
