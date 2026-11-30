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

## Manual acceptance still required

These checks require a human using real hardware and assistive technology. Browser viewport emulation and accessibility scans do not complete them.

- iPhone Safari and Android Chrome: join a lesson, draw or pan, rotate the device, open class actions and verify that the on-screen keyboard leaves the current task usable.
- A physical tablet with a pen: write, erase, pinch zoom, change pages and restore a checkpoint; confirm palm rejection and text readability.
- VoiceOver on Safari and NVDA on Chrome or Edge: find controls by name, search and select a named record, open and close Saved boards, complete a support request and hear validation/loading feedback without losing focus.
- At 200% browser zoom: complete the same tasks in both themes and confirm that controls remain reachable without page-wide horizontal scrolling.
