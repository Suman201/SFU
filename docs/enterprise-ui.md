# Portal interface foundations

The student, teacher, administrator and desktop workspaces use a common product palette and control language, with density chosen for the task.

## Composition

- Graphite–Teal is shared by every portal through `frontend/src/styles/_product-theme.scss`. Light mode uses canvas `#F2F5F6`, white surfaces, text `#203438` and actions `#0B7973`; dark mode uses canvas `#142125`, surfaces `#1E3035`, text `#EFF6F5` and actions `#78C9BF`. Coral marks live activity, amber marks attention and red marks errors. Reuse semantic tokens, including action foregrounds, in both themes.
- Workspace page titles use `--page-title-size`. Public reading pages use a larger editorial title and a constrained reading column. Admin headings stay compact for operational work.
- Use borders and spacing to group related content. Summary values form a quiet strip; avoid assigning a different decorative color to every metric.
- Keep the main action visible. Refresh and secondary navigation should have less emphasis. Empty workspaces show a setup path rather than repeated zero-value panels.
- Reuse the shared table toolbar, rows, overflow region and pagination. Reserve `row-menu-cell` for an actual compact menu; text actions require enough width and must not wrap letter by letter.

## Form controls

Shared field tokens define resting, hover and focus borders in both web and admin portals. Auth, billing and shared desktop forms use the same focus treatment. Composite search fields retain one surrounding border, which changes on focus within the group. Searchable record selectors use the same selected-option and loading states without exposing record IDs.

Apply `sfuDateTime` to date, time and local date/time inputs. The WTS adapter preserves native form values, validation and time-zone conversion; its popover must stay within the viewport and return focus on dismissal. Phone date/time fields, recovery forms, Finance navigation and the admin error-code search use 16px text.

## Settings and billing

`shared/section-navigation` provides vertical tabs with roving keyboard focus, Up/Down, Home and End. At narrow widths it uses a labeled native section selector. Each section retains its mounted controls so switching sections preserves unsaved edits.

Account settings group personal details, preferences, notifications, privacy, sign-in security and devices. Profile preferences link to the central account workspace. Classroom defaults keep the complete policy controls in ten focused sections, with an unsaved-change indicator. Class group overrides retain their inherited/default behavior.

Billing keeps the purchase history and currency totals together. Saved billing details are available in an expandable editor near the top. Editing future purchase defaults does not alter issued documents. Refunds, receipts, invoices and promotion documents retain their existing permissions and provider behavior.

## Classroom

On portrait phones, teachers choose Chat, Materials, or Class & participants below the whiteboard. The components remain mounted when changing panels. Do not replace this with conditional component creation that disrupts chat, media, recording or draft state.

The toolbar uses two horizontally scrollable rows on phones, leaving a larger canvas. Contextual formatting remains beside the selected content. Fit content centers current drawing objects within the available canvas; the zoom percentage and Ctrl/Cmd+0 continue to reset the view. View changes do not modify drawing objects or emit edit commands.

## Administrator and public pages

Class group session lists and report tables paginate independently in groups of ten. The editor is expandable. List view omits month/week navigation that does not apply to the list. Permission-aware controls retain their existing guards.

Public product pages, help pages and reading pages share the flat masthead, footer and approved brand artwork while keeping distinct content compositions. Home puts available teacher profiles before the lesson example, and omits empty paid-featured placements. Student progress puts attention signals first and uses compact two-column summaries on phones. Guides and policies use a table of contents and a readable text column on wide screens; the contents list returns to normal document flow on phones. Published CMS content remains authoritative, including contact forms, FAQs and policy notices.

The homepage hero retains its original viewport-filling minimum height, `calc(100svh - var(--home-header-height))`, including on phones. Preserve its gradient title when changing surrounding layouts.

## Verification

Use headless browser checks as required by `AGENTS.md`. Review actual desktop and narrow screenshots in both themes in addition to lint, builds and unit tests.

Relevant suites:

- `npm run test:p0:frontend` and `npm run test:admin:unit`
- `npm run test:experience:browser -- --project=chromium`
- `npm run test:account:browser -- --project=chromium`
- `npm run test:admin:browser -- --project=chromium --grep="staff can navigate"`
- `npm run test:p0:whiteboard`

The account suite includes section-navigation draft preservation, keyboard behavior, classroom preference persistence and phone layouts. Existing account and billing journeys continue to verify credential changes, device revocation and owned financial documents. Automated checks do not replace physical device or assistive technology testing.

## Verification snapshot — 9 December 2026

Production web, admin and desktop renderer builds and repository lint passed. Frontend unit tests passed (303), as did admin unit tests (23). The core route sweep covered 73 destinations in 146 desktop-light and phone-dark layouts, with zero automated accessibility violations. Focused teacher and admin sweeps followed the screenshot refinements.

Account security, billing documents and refunds, booking, discovery, regional preferences, native 200% zoom, public CMS publication, FAQ/contact and populated workspace journeys passed. Billing and the new settings sections also passed in Firefox and WebKit. The six classroom journeys covered synchronization, history, permissions, checkpoint restore, reconnects, touch pinch, shape tools/exports, contextual formatting and phone materials/chat panels.

Browser checks found and resolved switch click interception and finance selector synchronization. Tests were updated for the new section navigation, expandable billing editor and participant-local drawing viewport. Physical devices, assistive technology and packaged desktop chrome were not validated in this pass.


## Desktop coverage — 9 December 2026

The native Electron audit covered 71 screenshots in light/dark mode, including setup and invalid-address recovery, email sign-in, Google/Apple handoff and explicit linking for both roles, upcoming classes, calendar, recordings, devices, settings, class invitations and student exploration. Every role-appropriate route was checked at 900×640 and 1440×1000, with zero page errors and automated accessibility violations. Native report saving/cancellation, reminder persistence, institution-managed updates and reopening the saved institution passed. Screen-source selection, empty/error states and keyboard cancellation passed using a fixture source catalogue and the real sandboxed picker preload.

The complete shared desktop lesson journey passed against the real backend: private preparation, live media and device settings, drawing, chat, reconnect, a 30-page/1,500-object board, recording upload recovery, indexed video/audio, playback/seek/speed/resume, published notes, materials and restricted access. Playback verifies visible teaching marks independently of the board's light/dark palette. Fixtures use temporary recording storage and unique class names so local reruns remain isolated.

Desktop unit tests (44), distribution hosting, repository lint, contract drift and release documentation checks passed. The desktop renderer and a local unpacked macOS bundle built successfully. The native smoke command is included in macOS/Windows CI; the real backend/native and lesson checks run in Linux CI, with screenshots and traces retained. OS consent dialogs, real screen sources, physical media devices, signing/notarization and installer interaction remain release/device verification, as described in `desktop-distribution.md`.

## Account notification inbox

The bell reads `GET /api/v1/notifications/inbox`, an authenticated feed of the current account’s available class notices, tutor review updates and owned confirmed/cancelled/refunded bookings. It does not present onboarding tips as unread events. The feed contains the latest 50 updates and uses fixed, role-appropriate destinations.

`POST /api/v1/notifications/inbox/read` accepts the displayed IDs (1–50, unique), verifies ownership before writes and acknowledges the IDs saved. Class and tutor reads share their existing stored read status; booking receipts use deterministic account/event keys in `notification_inbox_reads`, whose primary index is created by MongoDB. No rewriting of booking or invoice snapshots is needed. Read status survives reload and sign-in, stays separate between accounts and leaves newly arrived updates unread. The client handles loading, an honest empty state, failed requests and retry without reporting an unsuccessful read as saved.

Lesson timestamps in the teacher workspace include the actual displayed time zone. A recurring schedule’s own zone is labelled separately; a one-off lesson does not show a misleading standalone UTC label. Checkout keeps its dedicated layout, and payment-result headings stay visible.

The additive inbox contract and the existing optional teacher review summary are included in the reviewed contract baseline; no incompatible wire-protocol change is introduced. Regression coverage lives in `notification-inbox.test.cjs`, `notification-feed.spec.ts` and `portal-ui-fixes.spec.ts`, alongside the existing portal, public-page and admin suites. All local browser checks remain headless.

## Verification snapshot — 11 December 2026

Repository lint, the reviewed contract check, production package/backend/web/admin builds and the desktop renderer build passed. Unit coverage passed across backend (900), frontend (308), admin (23), shared packages (230) and desktop (44): 1,505 tests in total. The real-service integration suite passed all 77 tests; the strengthened notification lifecycle test also passed its final isolated rerun.

The Chromium route inventory covered 73 destinations in desktop-light and phone-dark layouts. Dedicated payment, analytics-heading and mobile navigation-focus checks passed in Chromium, Firefox and WebKit. Browser fixtures use isolated synthetic accounts and real local backend services. Final renderer snapshots and independent output folders prevent rebuilds or concurrent report cleanup from changing files underneath a running browser check.

The final public suite passed all 45 checks; the core portal suite passed four checks and intentionally skipped the duplicate Firefox/WebKit route inventories. The admin run passed 32 checks and intentionally skipped two Chromium-only zoom cases; its two old navy-background assertions were corrected to the approved theme and passed in the six-check payment, heading and focus rerun. All three browser engines passed the new notification, time-zone, theme, home and phone-progress regression.

All checks in this pass stayed hidden. No native app or visible browser was launched. Physical devices, real stylus input, packaged desktop chrome and full screen-reader acceptance remain separate checks.

The subsequent hero/control review restored the original banner height while preserving the gradient and other UI fixes. Its final expanded-form audit passed across all 73 routes and 146 layouts, checking 560 field instances and 94 card instances with no focus, phone-text, missing-adapter, card-clipping or automated accessibility findings. All 43 source date/time inputs use the WTS adapter. The 24 selected dropdown, card, hero and real datepicker workflows passed across Chromium, Firefox and WebKit; production web/admin/desktop renderer builds and repository lint passed again.

Run the detailed field/card inspection with `CONTROL_AUDIT=1 CONTROL_AUDIT_STRICT=1 npm run test:experience:browser -- --project=chromium --grep='whole-site task pages'`. The audit expands details containing forms or filters, enters keyboard navigation before checking focus, and writes value-free control evidence alongside screenshots. It requires the same isolated backend services as the experience suite.
