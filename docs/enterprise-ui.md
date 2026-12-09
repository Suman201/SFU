# Portal interface foundations

The student, teacher, administrator and desktop workspaces use a common product palette and control language, with density chosen for the task.

## Composition

- Green identifies navigation and the calm workspace base. Rose identifies primary actions. Coral marks live activity and amber marks attention. Reuse semantic theme variables in both themes.
- Workspace page titles use `--page-title-size`. Public reading pages use a larger editorial title and a constrained reading column. Admin headings stay compact for operational work.
- Use borders and spacing to group related content. Summary values form a quiet strip; avoid assigning a different decorative color to every metric.
- Keep the main action visible. Refresh and secondary navigation should have less emphasis. Empty workspaces show a setup path rather than repeated zero-value panels.
- Reuse the shared table toolbar, rows, overflow region and pagination. Reserve `row-menu-cell` for an actual compact menu; text actions require enough width and must not wrap letter by letter.

## Settings and billing

`shared/section-navigation` provides vertical tabs with roving keyboard focus, Up/Down, Home and End. At narrow widths it uses a labeled native section selector. Each section retains its mounted controls so switching sections preserves unsaved edits.

Account settings group personal details, preferences, notifications, privacy, sign-in security and devices. Profile preferences link to the central account workspace. Classroom defaults keep the complete policy controls in ten focused sections, with an unsaved-change indicator. Class group overrides retain their inherited/default behavior.

Billing keeps the purchase history and currency totals together. Saved billing details are available in an expandable editor near the top. Editing future purchase defaults does not alter issued documents. Refunds, receipts, invoices and promotion documents retain their existing permissions and provider behavior.

## Classroom

On portrait phones, teachers choose Chat, Materials, or Class & participants below the whiteboard. The components remain mounted when changing panels. Do not replace this with conditional component creation that disrupts chat, media, recording or draft state.

The toolbar uses two horizontally scrollable rows on phones, leaving a larger canvas. Contextual formatting remains beside the selected content. Fit content centers current drawing objects within the available canvas; the zoom percentage and Ctrl/Cmd+0 continue to reset the view. View changes do not modify drawing objects or emit edit commands.

## Administrator and public pages

Class group session lists and report tables paginate independently in groups of ten. The editor is expandable. List view omits month/week navigation that does not apply to the list. Permission-aware controls retain their existing guards.

Public product pages, help pages and reading pages have distinct compositions. Guides and policies use a table of contents and a readable text column on wide screens; the contents list returns to normal document flow on phones. Published CMS content remains authoritative, including contact forms, FAQs and policy notices.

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
