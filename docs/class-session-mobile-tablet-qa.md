# Class Session Mobile And Tablet QA

Updated 17 December 2026

This note tracks the P0 mobile/tablet hardening pass for live class-session pages.

## Status

Teacher/student classroom fixtures now run headlessly against the real backend, MongoDB and Redis. The whiteboard CI gate checks shared drawing, permissions, persistence, responsive layouts and the materials/filter UI. Actual screenshots are written under `reports/p0-whiteboard/`; no mockups are used as browser proof.

The automated coverage below is separate from the remaining physical-device and screen-reader acceptance checks. The full viewport/state matrix remains a regression checklist, not a claim that every combination has been tested.

How to read this document: fully struck-through lines are complete. Unstruck lines remain open.

## Hardening Applied

- ~~Student waiting/error pages now use dynamic viewport height and safe-area padding. Done.~~
- ~~Student live controls reserve extra bottom space when media errors or network warnings add rows. Done: this reduces PiP/chat overlap risk.~~
- ~~Student live controls, top actions, drawer close buttons, and media buttons have coarse-pointer tap target hardening. Done.~~
- ~~Student materials drawer now uses full drawer mode instead of compact sidebar mode. Done.~~
- ~~Materials drawer content scrolls internally instead of growing beyond the drawer. Done.~~
- ~~Teacher waiting/error pages now use dynamic viewport height and safe-area padding. Done.~~
- ~~Teacher tablet portrait gets a larger whiteboard row so the canvas stays meaningful before the sidebar. Done.~~
- ~~Teacher media menu, drawer triggers, device controls, status strip, and participant moderation buttons have coarse-pointer tap target hardening. Done.~~
- ~~Teacher class-session shell uses contained touch behavior while preserving canvas-specific drawing behavior. Done.~~

## Verification Completed

- ~~Frontend build. Done: `npm run build --workspace @native-sfu/frontend` passed with the repo-supported Node 22 runtime outside the sandbox.~~
- ~~Frontend regression suite. Done: `npm run test:p0:frontend` passed with 252 tests, including picker keyboard behavior and search error/cancellation recovery.~~
- ~~Backend regression suite. Done: `npm run test:p0:backend` passed with 899 tests, including scoped lookup names, roster deduplication and server-generated course IDs.~~
- ~~Whitespace check. Done: `git diff --check` passed.~~

## UI Acceptance Coverage

`tests/browser/whiteboard-ui-acceptance.spec.ts` covers:

- Searchable named course, batch and student controls, including keyboard selection, cancellation and empty results.
- Real filter request IDs, teacher-owned course isolation, and absence of roster data in student filter responses.
- New named-course creation with a server-generated ID and selection of that course for the next batch.
- Account appearance preferences saved on the server: app dark with OS light, and app light with OS dark.
- Classroom material labels, contrast, keyboard file upload, 44px action targets, Refresh visibility and scroll access at tablet/phone sizes.
- Automated WCAG A/AA checks for the analytics filters and material panel, including expanded and empty picker states.

Evidence: `reports/p0-whiteboard/ui-evidence/` contains named analytics, course picker, tablet dark materials, phone dark materials and phone light materials screenshots. The existing classroom feature matrix also captures real teacher/student whiteboards and phone layouts in `reports/p0-whiteboard/feature-matrix-evidence/`.

The materials panel uses the app theme tokens, keeps uploads keyboard-focusable, names link/archive controls, and scrolls compact content rather than hiding actions.

## Whiteboard release checks

Run the two additional classroom checks with the isolated services and classroom build below.

```sh
npm run test:p0:whiteboard -- whiteboard-resilience.spec.ts
```

- The delivery check enrolls 30 distinct students in one class and connects them to a teacher over authenticated sockets. It checks the order of 30 edits, retries the sixth operation with its original ID, disconnects one viewer for ten edits, verifies the saved snapshot against the original element IDs and checks delivery after rejoin. The timing file measures local acknowledgements only. This test does not start 30 video feeds.
- The browser check uses a teacher and a student. It drops a board update, delays later updates by 350 ms and interrupts snapshot reads. One failed read should recover automatically. Three consecutive failures should leave the board read-only with a retry button. Both clients should have the same content after recovery. Leaving or rejoining cancels a superseded read.
- Open **Slides → Read current slide** or focus the canvas and press Enter. Check typed text, equation source, shape labels, file names and tables. Handwriting is counted as strokes. Images and handwriting have no automatic transcription. Escape should return focus to the invoking control.
- During live lessons, **Pen settings → Stylus only for touchscreens** ignores finger edits while keeping two-finger navigation. The setting starts off and applies to this board instance. Mouse and touch pressure must never change pen width.

For release evidence, record the build, device model, operating system, browser, input or assistive technology, and any difference between expected and actual behavior. Use synthetic class work for screenshots.

## Manual Acceptance Remaining

- Test iPad with Apple Pencil and Android with an active stylus. Rest a palm before and during pen input, vary pressure, cancel a stroke, pinch, rotate and resume drawing. Check the student copy for stray marks or missing strokes. Repeat with stylus-only mode off.
- In VoiceOver, TalkBack and NVDA, navigate from tools to the slide reader and back. Confirm the slide title and permission changes are announced once, drawing does not flood announcements and the recovery action is reachable at 200% zoom.
- Run a staging lesson at the intended class size with real camera, microphone and relay traffic. Interrupt a student's network during a turn, restore it and compare both boards and the saved work. Capture delivery latency, dropped frames, resource utilization and reconnect times.
- Viewport/state combinations below that are not covered by the automated screenshots.

## Viewport Matrix To Prove In Browser

Target mobile portrait:

- 360x740
- 390x844
- 430x932

Target mobile landscape:

- 740x360
- 844x390
- 932x430

Target tablet portrait:

- 768x1024
- 820x1180

Target tablet landscape:

- 1024x768
- 1180x820

Desktop regression:

- 1366x768
- 1440x900

## Required Screenshot States

Student:

- prejoin modal
- live camera-only stage
- live screen or whiteboard share with teacher PiP
- chat open
- materials open
- participant panel open
- reconnecting state
- ended/forbidden state

Teacher:

- whiteboard default
- 3-dot menu open
- device settings drawer open
- class status drawer open
- participant sidebar/cards
- confirmation modal open
- chat/private/broadcast visible
- whiteboard math/templates menu open

## Verification Commands

Use Node 22 and Docker for the isolated browser fixture:

```sh
npm run build -w @native-sfu/backend
npm run build:p0:classroom
npm run test:p0:frontend
node scripts/p0-ci-services.cjs up
npm run test:p0:whiteboard
node scripts/p0-ci-services.cjs down
npm run build -w @native-sfu/frontend
npm run contracts:check
git diff --check
```

`npm run test:p0:whiteboard -- --grep 'named filters'` runs just the materials/filter/course UI acceptance. The full whiteboard command runs this journey alongside the real teacher/student whiteboard scenarios and is included in Product/admin CI.
