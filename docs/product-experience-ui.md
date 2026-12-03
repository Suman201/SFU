# Product experience and UI consistency

This pass follows the discovery and workspace redesigns. It covers the public account entry points, student and teacher tasks, classroom handoffs, native shared pages and administration. The interface stays English. It uses the existing green, rose, coral and amber palette and the existing light and dark themes.

## Experience principles

- Put the next useful task ahead of secondary information. New students receive a short choose/book/learn introduction instead of several empty progress panels. Returning students keep their actual next lesson and homework. The teacher's next lesson remains prominent; repeated session actions in lists are secondary.
- Use one reading rhythm across workspace pages: consistent headings, spacing, surfaces, form labels and actions. Dedicated live-classroom and whiteboard layouts remain separate so teaching content keeps its space. Calendar, classroom and administration captions are larger. Mobile form text avoids small-text browser zoom.
- Use familiar class and purchase names. "Class group" replaces visible "batch" labels in learning and management tasks. Display helpers remove the generated booking suffix from class names while record IDs, editing models, routes and API values are preserved. Admin investigation references remain available.
- Keep feedback next to its task. Sign-in and registration explain invalid fields, retain password-manager support and offer password visibility. History, progress and assignment failures have recovery actions. A failed read is distinct from an empty account. Ordinary class and financial permissions remain server-controlled.
- Make continuing after a lesson easy to find. Class history supports name search and a direct **Ask the teacher** action. Class review has named recording, material, homework and question sections. A direct question link waits for the class to load, then focuses the visible question field. Ended classes link to review and follow-up; native students can open their recording workspace.
- Keep financial information visible on phones. Purchase, refund, booking, completed-class, earnings and payout tables opt into labelled records below 640px. Desktop tables and document/refund actions remain available. Explicit table roles and headers preserve relationships for assistive technology. Currency totals remain separate and use the same server amounts.
- Preserve the calendar’s grid semantics when changing dates, resizing and switching appearance. Keep class management focused. Optional classroom settings are collapsed, mobile schedules start in list view and roster/session records stay readable on phones. Roster search and status filters are real; learning-activity links use the authorized analytics view. Removed placeholder view/export controls and browser-only messaging/access actions that did not persist or send anything. Real lesson-specific private Q&A remains available.
- Make teacher setup understandable. Lesson availability has numbered task links for creating an offer, adding times and reviewing published availability. Recent bookings have working name and status filters. Search and filtering describe the loaded recent records, without implying an unimplemented historical search.
- Administration shares readable text, predictable controls and mobile targets. Primary actions use rose with readable ink, while green remains the navigational base. Permission-aware links, review gates and destructive confirmations remain in force. The finance shortcut sits with the dashboard's actions instead of above its heading.

The design review uses [Nielsen's usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) for clarity, consistency, feedback and recovery, and [WCAG 2.2](https://www.w3.org/TR/wcag/) as the accessibility reference. These are review criteria, not a claim of certification.

## Verification and evidence

`npm run test:experience:browser` runs the new acceptance checks against the real isolated backend. The inventory covers 73 guest, student, teacher, shared native-renderer and administration destinations at 1440px in light mode and 390px in dark mode. Shared native-renderer pages use 900px for the second layout, matching the Electron window’s enforced minimum width. The inventory runs in Chromium; task interactions run in Chromium, Firefox and WebKit. Existing public-content, discovery, account, finance, admin and classroom suites continue to cover the broader behavior.

The task journey covers invalid account forms, password visibility, a real free reservation, mobile financial records without horizontal scrolling, booking filters, completed-class search, a private follow-up question, assignment submission, history outage recovery, teacher availability, class details, calendar resizing and period navigation, and the ended-class handoff. Completed-session data is a synthetic fixture in the isolated acceptance database. No live customer records or messages are used. The native device preview uses Chromium’s generated camera stream rather than physical hardware.

Screenshots and reports are written under `reports/experience/`, with traces under `test-results/experience/`. Both are ignored locally and collected by product CI. The shared presentation helper waits for fonts and active finite transitions, with a bounded wait. Paused animations inside closed disclosures and idle admin controls cannot hold verification open indefinitely.

Automated browser checks and this heuristic review do not substitute for observing first-time students and teachers, physical-device testing or assistive-technology testing. The manual acceptance tasks in [product usability acceptance](product-usability-acceptance.md) still apply.

Local verification on 3 December 2026:

- Production web, administration and shared desktop-renderer builds passed.
- Frontend unit tests: 280 passed. Admin unit tests: 17 passed. Desktop unit tests: 44 passed.
- Public contract baseline and release/environment-documentation checks passed.
- Route inventory: 73 destinations in 146 layouts, with no reported accessibility violations. The populated student/teacher task journey and calendar resizing/navigation checks passed in Chromium, Firefox and WebKit.
- Account, public content, discovery and workspace acceptance: 28 passed, with the two expected native-zoom skips outside Chromium.
- Finance acceptance: 3 passed across Chromium, Firefox and WebKit. Administration acceptance: 16 passed across Chromium and WebKit.
- Classroom acceptance: 3 passed, covering calendar/invoice delivery and the real paid-learning, media, reconnect, recording and private-question journey.
- Shared-whiteboard acceptance: 5 passed, covering shared drawing, history, permissions, persisted restores, feature controls, touch gestures, shape/connector exports and classroom materials.
