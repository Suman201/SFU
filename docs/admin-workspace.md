# Sapiovian admin workspace

The admin portal uses the existing Angular application, API endpoints, permissions and approved Sapiovian brand assets.

## Interface

- Grouped navigation for teaching, people/curriculum, business and system modules. Module search filters navigation only, so it does not imply a platform-wide data search.
- A collapsible desktop sidebar, persistent local width preference and a mobile drawer with focus trapping, Escape dismissal, focus restoration and background scroll locking.
- A compact top bar, current module context, account identity, theme control and sign-out action.
- A dashboard with four primary metrics, live classes, operational action items, platform totals and working shortcuts. Missing data displays a dash until the backend responds.
- Consistent page headers, compact summaries, readable table rows, quieter status badges, aligned controls, pagination, forms and detail cards throughout management modules.
- Secondary filters are available under **More filters** on the busiest reports; all existing filters still bind to their original controls and API queries.
- A redesigned sign-in page with inline field validation. Session and access redirect notices survive the subsequent guest-guard check.
- Keyboard-safe confirmations with conservative initial focus and the existing confirmation/cancellation behavior.

## Styling structure

`apps/admin-portal/src/styles.scss` defines light/dark semantic colors, text contrast, focus states, loading and brand presentation. `src/styles/_workspace.scss` owns shared workspace typography, density, tables, filters, forms and responsive rules. It uses the existing `data-table-*`, `data-pill`, `table-action` and related table conventions.

Feature-specific layouts live inside the `admin-pages` CSS layer. Shared workspace rules are unlayered so the common design stays consistent without competing page overrides or new `!important` declarations. Repeated page-header, summary, filter and pagination styles have been removed from individual features. Keep a feature's unique layout in its stylesheet; update the shared foundation for common controls.

The shell, dashboard, authentication and public reference pages have their own bounded layouts. The public Error Encyclopedia remains accessible without an admin session. Its incident log remains protected.

The small shared `AdminIcon` component renders the portal's line icons from typed local SVG paths. There is no new icon or UI framework dependency.

## Date and time controls

All 43 editable date/time fields across the website and admin use `wts-date-time-picker` 1.1.0 through the shared standalone `DateTimePicker` directive. Student library filters, teacher availability/assignments/profile/promotions, admin finance/invoices/reports/schedules/retention and the shared desktop calendar use the same integration. The calendar's period control now chooses a date using WTS, including the selected week when the week view is active.

Import `DateTimePicker` from `apps/frontend/src/app/shared/date-time-picker/date-time-picker` in every owning standalone component and add `sfuDateTime` to each `input[type=date]`, `input[type=time]` or `input[type=datetime-local]`. Keep the original input, labels, Angular bindings and native constraints. HTML time steps are seconds; the adapter converts them to WTS minutes and checks the exact native step/base before committing. Canonical date, time and wall-clock datetime strings stay unchanged; scheduling services retain responsibility for time zone and daylight-saving resolution.

The calendar button, field click and Alt+ArrowDown open WTS in a native dialog. Selection remains a draft until Apply; Cancel/Escape preserve the saved form value, and Clear empties it using the normal input/change events. Required validation, programmatic resets, disabled controls and permission fieldsets remain effective. Shared styles map WTS to both portal themes. The adapter supplies the calendar rows and full date names missing from WTS 1.1.0's grid markup; retain those checks when upgrading the package.

`date-time-picker-acceptance.spec.ts` runs in admin CI with the real isolated backend, MongoDB and Redis. It covers student, teacher, admin and desktop-calendar routes, actual slot publishing, filter requests, keyboard dismissal, time intervals and light/dark layouts. Evidence is written under `reports/date-time-picker/`. The shared unit tests cover reactive forms, ngModel, direct bindings, date bounds, required fields, permission changes, dynamic cleanup and ambiguous local times. Native desktop packaging continues to use the same frontend source and styles.

Verified on 7 December 2026: locked installation and dependency-tree checks, website/admin/desktop-renderer production builds, 291 frontend and 23 admin unit tests, and the picker acceptance journey in Chromium, Firefox and WebKit passed. All 43 date/time inputs have the adapter. The browser checks produced 24 screenshots and no automated accessibility violations in the checked dialogs, including an open time menu. The existing admin workflow and native Chromium 200% zoom checks also passed. Desktop interaction was checked through its shared browser route; the native renderer was built separately.

## Angular toolchain

The website, admin portal and desktop renderer use Angular 22.3.0 with Node 22.22.3 and TypeScript 6.0.x. Backend/library TypeScript tooling remains on its existing supported version.

The root Babel 7 core and polyfill pins keep npm's shared dependency layout compatible with the existing Jest tooling. Angular's Babel 8 packages resolve within the Angular workspaces. The root Angular DevKit 22 and Chokidar 6 keep the Angular CLI watcher peers aligned while Nest's older CLI dependencies remain scoped separately. Keep these compatibility pins together when updating the build tools.

After dependency changes, run `npm ci` and `npm ls --all` before the builds and regression suites. The admin router path mappings also keep shared website recovery forms on the admin application's router instance.

## Lint

Run `npm run lint` from the repository root to check the backend, website and admin workspaces. Both Angular applications discover the shared root `eslint.config.mjs`, which applies the recommended ESLint and TypeScript rules to their source and unit tests. Shared frontend components and the desktop renderer source are included. Generated build output, coverage, reports and dependency folders are excluded.

The backend keeps its separate configuration and type-aware promise checks. ESLint and the TypeScript parser/plugin are explicit, pinned root development dependencies, so the portal commands do not rely on an accidental dependency of another workspace. All three workspace lint commands reject warnings with `--max-warnings=0`. Production code must not introduce explicit `any`; test doubles retain the existing backend policy allowing partial mocks. TypeScript compilation continues to check templates and types alongside lint.

Product/admin CI runs `npm run lint` after building the workspace dependencies. Keep this gate enabled when changing lint rules or updating the toolchain.

Verified on 7 December 2026: `npm ci`, `npm ls --all` and root `npm run lint` passed with zero lint errors or warnings. The backend's 900 tests, frontend's 291 tests and admin's 23 tests passed, along with the backend/website/admin builds, desktop renderer build, public contract check and release-documentation check. The root dependency pins retain the existing backend lint toolchain.

## Validation

Build the portal before running browser checks:

```sh
NG_BUILD_MAX_WORKERS=2 npm run build -w @native-sfu/admin-portal -- --configuration production
npm test -w @native-sfu/admin-portal
```

`tests/browser/admin-makeover-acceptance.spec.ts` uses the actual Nest backend, isolated MongoDB and Redis. It signs in through the UI, verifies seeded backend records, navigation search/collapse, user filtering and editing, safe confirmation cancellation, catalogue writes, invoice drafts, management routes, light/dark views, mobile navigation, logout and non-admin access. Screenshots come from the running application. The class records are database fixtures for admin presentation; this test does not establish classroom media performance.

Use a dedicated local MongoDB URL whose database is `whiteboard_acceptance`, an isolated Redis instance and local test JWT/TURN secrets. `ADMIN_MAKEOVER_UI_OUTPUT` controls screenshot output. For example, after setting those environment variables:

```sh
npm run test:browser -- tests/browser/admin-makeover-acceptance.spec.ts \
  --project=chromium --project=firefox --project=webkit \
  --output=/tmp/sapiovian-admin-acceptance
```

The existing `admin-portal-runtime-smoke.spec.ts` supplements this with API fixtures for 19 list/detail routes at desktop, tablet and mobile widths. `error-encyclopedia.spec.ts` checks public code pages and protected-log entry points. These fixture/outage checks are separate from the real-backend acceptance flow.

All checks run headlessly. No native development app or visible browser is required. Deployment uses the existing admin build and environment configuration; no database migration, new service or credential is required for the makeover.


Validated on 29 October 2026: the real-backend acceptance flow passed in Chromium, Firefox and WebKit, including 1440px, 820px and 390px layouts. The existing admin root integration test passed, along with all 12 route/reference regression checks across those browser engines. Headless screenshots include the dashboard, user directory/detail, invoice editor, catalogue, sign-in, dark mode and mobile navigation.

The production build also passed. Its real-backend acceptance flow and all four route/reference regression checks were rerun successfully in Chromium.

## Operational workflows

Saved-whiteboard review and controlled recovery, booking reconciliation/refund retries, managed staff permissions, session renewal and currency-separated cash reporting are described in [Admin operations](admin-operations.md), including additive index preparation and real-backend acceptance commands.

## Staff usability completion

The follow-up navigation, form-feedback, permission-recovery and native-zoom work is documented in [Admin usability completion](admin-usability-acceptance.md). Its real-backend browser checks run in the product/admin CI suite.
