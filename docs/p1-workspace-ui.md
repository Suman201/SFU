# P1 workspace and account UI

This pass extends the P0 discovery foundations to signed-in workspace navigation, student and teacher dashboards, the class library, public learning resources and the billing centre. The interface remains English.

## Workspace navigation

The shared header switches to a persistent sidebar on student, teacher, account, calendar, class-library, booking-history and payment-detail routes. Navigation is grouped by learning or teaching, management and account tasks. The current destination is marked, and students and teachers receive the links relevant to their role. Existing route guards and server authorization remain authoritative.

Public discovery and booking selection retain the website header. Native desktop routes, whiteboard and classroom routes retain their dedicated layouts. The shared app outlet remains mounted during navigation. The sidebar includes account identity and sign-out; the workspace bar retains display currency, class notices, teacher notices and appearance controls.

On smaller screens, navigation uses a native modal dialog with keyboard trapping, Escape dismissal and focus restoration. A skip link focuses the current page's main content. Workspace pages use the available content width and omit the marketing footer; help stays available in navigation.

## Dashboards

The student dashboard prioritizes a current live lesson, otherwise the earliest actual scheduled session across active class groups. This replaces the previous assumption that the first enrollment was the next lesson. Assignments are ordered by due date, with dated work before work without a deadline. Loading and retry states distinguish unavailable homework or session data from an empty list. Leaving an ordinary class requires confirmation before the existing enrollment action runs. Booking-backed classes direct students to manage the reservation.

The teacher dashboard leads with the next teaching action, four operational counts and the schedule. Class-group search and status filtering replace inactive view and customization controls. The table keeps the shared table pattern, keyboard-accessible horizontal scrolling and existing session, detail, reschedule and delete actions. Class health, recordings and private-message indicators remain available in a disclosure below the primary tasks. Creation and scheduling retain their existing forms and server checks.

Display helpers omit the generated UUID suffix from booking-backed class labels. API identifiers, teacher editing models and financial references retain their original values.

## Resources and billing

The class library adds quick resource-type filters and compact mobile filtering. Its existing server query, pagination, publication checks and authorized document/context links remain in use. Display labels use readable class names and status text.

The built-in public resource catalogue adds local title/summary search, student/teacher audience filters, grouped guide cards, clear empty states and shareable query parameters. Existing article links and section anchors remain available. A published CMS resources page still replaces the built-in catalogue; article publication and policy behavior remain unchanged.

Billing leads with currency-separated totals and purchase history. Saved details appear below the purchase/refund workspace and remain directly reachable from the page heading. Existing form validation, saved defaults, owned documents, invoices, receipts, refund history and promotion document links remain in use. Failed or loading history is distinct from a genuinely empty list.

## Verification

The frontend unit suite covers workspace presentation boundaries, class-name formatting and existing functionality. Browser acceptance uses the real isolated backend and synthetic reservations, class groups, assignments and a completed-session fixture. It covers empty and populated dashboards, role-specific navigation, mobile focus restoration, class filters, assignment retries, class-library access, saved billing details and public resource search. Screenshots and automated accessibility checks cover desktop, tablet, narrow mobile, light and dark layouts.

Evidence is stored under `reports/product-usability/workspace/<browser>/`. Synthetic names and purchases are test data. These headless checks do not replace physical-device and assistive-technology review.

The longer unit run also exposed lifecycle callbacks in lesson-recording recovery that survived injector destruction. The service now removes its online listener and recovery interval on destruction. Active recording, durable capture data and upload behavior are retained and covered by the existing recording regressions.

### Completed checks

- Production web and desktop renderer builds passed.
- Frontend unit tests: 280 passed. Desktop unit tests: 44 passed.
- Contract checks passed.
- P1 workspace browser acceptance: passed in Chromium, Firefox and WebKit.
- Account, booking, discovery, usability and public-content browser regressions: 25 passed across Chromium, Firefox and WebKit. Two expected skips limit the native Chromium zoom case to Chromium; its 200% zoom check passed.
- Finance browser acceptance: 3 passed across Chromium, Firefox and WebKit, covering booking earnings, currency payouts, historical policy review, permission boundaries and responsive light/dark layouts.
- The finance acceptance test uses the workspace top-bar appearance control directly at mobile widths. The billing empty-state and lesson-offer landmark selectors also passed in all three browsers.

The interrupted browser checks were completed on 3 December 2026. Desktop CI for the P1 implementation passed. The product CI attempt stopped during an external FFmpeg package installation timeout before application verification; it is separate from the completed local checks above.
