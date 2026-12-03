# Product usability acceptance

The website, desktop renderer and admin portal share the existing English interface and theme tokens.

## Product changes

- Classroom board captions and secondary status text are larger. The visible **Class actions** control opens the existing teaching, media and recording actions.
- **Save checkpoint** stays visible. **Saved boards** expands the checkpoint and previous-class controls with native keyboard behavior. Restore warnings and local-backup actions remain visible.
- An autosave superseded by student commands already applied in order is deferred until the next save. Unknown concurrent changes still preserve the local board and require recovery. Background save failures remain in recent errors without covering teaching controls.
- Library, learning overview, progress and lesson recap copy use familiar resource names and concrete empty-state guidance.
- Student support offers a named **Related class** selector. Opening support from a lesson or recording retains that context automatically; choosing another class clears the old lesson, room and recording context together.
- Admin filters and forms search teachers, students, courses, class groups, lessons, people and assigned staff by name. Selection submits the original record ID. Existing URL selections resolve to names independently of the first results page.
- Admin course creation asks for a name and assigns its reference internally. Existing courses can still be selected when creating or editing class groups.

## Access and failure behavior

Name searches use the existing teaching and user-directory permissions. Staff without directory access see an unavailable picker and can clear an existing filter without loading private names. Permission or account changes cancel pending searches and clear cached names. Failed or deleted-record lookups preserve the bound ID until the operator explicitly changes or clears it.

Historical filters include inactive records; the existing server authorization and validation still govern writes. Resource, transaction and provider references used for technical investigations remain available.

## Automated acceptance

- `npm run test:p0:frontend` covers local and remote combobox keyboard behavior.
- `npm run test:admin:unit` covers form IDs, disabled controls, permission changes, delayed responses and queued search cancellation.
- `npm run test:p0:backend` covers literal lesson-name search combined with existing course, teacher and status constraints.
- `npm run test:admin:browser` includes real Chromium and WebKit name selection beyond the first directory page, course creation, named filter chips, narrow dark-theme pickers, accessibility checks and teaching-only staff permissions.
- `npm run test:p0:whiteboard` includes linked student support context, saved-board keyboard disclosure, material upload, contrast, touch targets and existing drawing, permissions, reconnect and restore journeys.

Screenshots are written to `reports/admin-ci/name-picker-evidence` and `reports/p0-whiteboard/ui-evidence` by the acceptance suites.

## Content and preference consistency

Profiles, account settings, checkout and billing use plain English labels. Billing country selections show worldwide country names and submit the existing country codes. Account and profile formatting controls show English regional names and examples; older saved formatting preferences remain selectable. Time-zone pickers show city and time-zone names while retaining the original IANA identifiers, including aliases.

Small text in profile, booking and chat styles is at least 12 CSS pixels. Chat states use theme-aware contrast colors. Chat history and billing tables have labelled keyboard focus. Wide account and billing tables support horizontal arrow-key scrolling across browsers; mobile billing now presents labelled records without horizontal scrolling. Student profile updates and errors are announced as status and alert messages. Chat-history navigation keys do not activate whiteboard tools.

`npm run test:account:browser` also covers reservations, hosted checkout handoff, invoices, refunds, the profile and teacher-directory screens, named regional preferences, invalid empty-country submissions, keyboard access, mobile financial records and both theme palettes at desktop and phone widths. Its Chromium-only native zoom test changes the browser's own Page zoom setting to 200% in a temporary profile, verifies the viewport zoom ratio, and checks account, billing, student profile and whiteboard controls in both themes. These checks run in the existing product CI workflow.

Screenshots for this pass are under `reports/product-usability`. The classroom UI check includes an actual teacher/student chat exchange and keyboard focus in its message history.

## Whiteboard reference

[Web Whiteboard](https://webwhiteboard.com/) was reviewed as a reference on 1 December 2026. Its public guide documents a left toolbar, pen presets, sticky notes, text, shapes and direct export. The interactive site redirected the headless review to Miro's sign-up screen, so a full interactive comparison was not possible in that session. The SFU whiteboard's drawing, contextual tools, exports, saved lessons and classroom permissions remain covered by the existing real-classroom acceptance checks.

## Expanded whiteboard shape library

The built-in **Shapes** library contains 54 choices in Basic, Lines & arrows, Callouts, Flowchart and Brackets. Search includes familiar aliases such as oval, process, decision and storage. The library supports keyboard navigation, phone layouts and desktop drag-and-drop. Clicking the board places a shape at a useful default size and selects it for editing; dragging sizes a shape and keeps the drawing tool active. Square and circle choices work without a keyboard modifier.

Selection controls provide shape replacement, text editing, fill and border colors, solid/dashed/dotted borders, width, opacity and rounded-box corner radius. Replacement preserves the object ID, dimensions and text. Labels wrap and fit inside shapes; oversized labels display an ellipsis while keeping their full editable text. Asymmetric shapes retain their orientation through rotation and flipping.

Straight, elbow and curved connectors attach to the blue points on objects and follow their movement or resizing. **Select** exposes connector properties, including **Detach ends** for manual repositioning. Copying a diagram or duplicating a page remaps its connector targets to the copied objects. Copying a connector without its targets leaves a detached line at the copied position.

Existing shape IDs and saved color values are preserved. Default neutral ink adapts to light or dark paper during rendering, while other palette colors retain their values. Theme changes repaint the canvas immediately. The shared web/desktop component uses the same path definitions for shape icons, canvas outlines and PDF vectors. Transparent content and non-Latin shape labels use a complete raster page when needed to preserve compositing and font rendering.

`npm run test:p0:whiteboard` includes a real shared-lesson shape journey: search, placement, styling, inline label synchronization, replacement, attached movement, undo/redo, drag-and-drop, PDF downloads, checkpoint save and reload. The frontend suite covers connector copying, detachment, permissions, rotation, long labels and all 54 vector definitions. `npm run test:account:browser` checks the production gallery and shape inspector in Chromium, Firefox and WebKit, and the gallery at native Chromium 200% zoom.

Screenshots and PDF checks are saved under `reports/p0-whiteboard/shape-evidence` and `reports/product-usability/shape-gallery`.

## Manual acceptance still required

These checks require a human using real hardware and assistive technology. Browser viewport emulation and accessibility scans do not complete them.

- iPhone Safari and Android Chrome: join a lesson, draw or pan, rotate the device, open class actions and verify that the on-screen keyboard leaves the current task usable.
- A physical tablet with a pen: write, erase, pinch zoom, change pages and restore a checkpoint; confirm palm rejection and text readability.
- VoiceOver on Safari and NVDA on Chrome or Edge: find controls by name, search and select a named record, open and close Saved boards, complete a support request and hear validation/loading feedback without losing focus.
- Firefox and Safari native 200% zoom: repeat the tasks in both themes. Native Chromium zoom and responsive reflow already have automated coverage.
