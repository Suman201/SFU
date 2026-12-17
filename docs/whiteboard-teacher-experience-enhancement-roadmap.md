# Whiteboard Teacher Experience Enhancement Roadmap

## Purpose

This document captures how much the live class-session whiteboard can still improve from a teacher's perspective.

The current whiteboard foundation is already strong: teachers can draw, annotate, use math tools, import lesson assets, share the board as video, grant controlled student participation, export notes, and persist board memory. The remaining opportunity is mostly about making the board feel faster, more teacher-native, and more polished for real classroom delivery.

## Teaching tools and group activities, December 2026

The teacher opens **Menu → Teaching tools** on the classroom board, including in private preparation. On a phone choose a tool in the header. **Class quiz** and **Breakout boards** also have direct menu entries during live lessons. Students only see the activities they can join.

### Math coach

Enter an expression or use the first equation found on the slide. A proposed answer is optional. Arithmetic, parentheses, fractions, decimals and linear equations in x use an exact rational checker. A rounded decimal is different from a repeating fraction. Nonlinear equations and unsupported syntax require manual review. When a local language model is configured it drafts a plain-language explanation. The checker determines the result independently. Review and edit the steps before adding a worked slide. The check and the private prompt stay out of the shared board.

### Class quiz

Review the current slide text, choose one to five questions and generate an editable draft. Only the displayed lesson text is sent to the model. Students do not see the draft. Publish to collect a single response from each enrolled student. The teacher can inspect replies, then close the quiz to reveal the answer key. Students only see their own answers. Drafts are temporary. The latest published quiz remains available in the live classroom until another is published.

### My library

Save the current slide or the whole deck to your private account. Search, preview, rename or delete saved copies. Insert into another lesson to create new slides with independent page and object IDs. Existing slides, the original library copy and other teachers' materials stay separate.

### Geometry lab

Drag the vertices of a triangle or change their coordinates. Side lengths, angles, perimeter and area update together. A circle links centre, radius, diameter, circumference and area. Each square is one unit. Moving the centre preserves the radius. Select an inserted diagram and use **Edit construction** to adjust its points again. Resizing the diagram on the shared canvas scales the illustration without changing its mathematical coordinates.

### Breakout boards

Create up to eight named groups from the live roster and adjust the assignments. Each group shares one 750 KB worksheet with the teacher. The activity uses no additional camera, audio or recording streams. Concurrent edits to different objects merge. If two writers change the same object, choose which edit to retain. The editor checks for updates every 1.7 seconds while visible and downloads a sheet only when its revision changes. Teachers can move between groups or explicitly copy a sheet to the class. End the activity to close group access. Copy any work needed for discussion before ending the round.

### Deployment and verification

1. Build the backend and run the existing **setup:admin-operations** command with the deployment database configuration before starting production workers. This creates the teacher library, group, practice and quiz indexes. Production startup checks the unique indexes for one active quiz and one active breakout per session. The setup command is repeatable and stops on duplicate records.
2. For AI drafts, set WHITEBOARD_AI_URL to a trusted private Ollama origin reachable from the backend and WHITEBOARD_AI_MODEL to an installed model that accepts structured chat output. For a backend and model running on the same host, a tested example uses http://127.0.0.1:11434 and qwen3.5:0.8b. A container requires its own reachable internal service address. Keep the model endpoint private. Only a teacher request sends the selected lesson text or math problem, proposed answer and check. There is no automatic upload of student boards, submissions, roster, audio or video. With configuration absent or a model response invalid or unavailable, the UI identifies local explanations and practice drafts. Model suggestions require teacher review.
3. The existing classroom test configuration includes **whiteboard-studio.spec.ts**. It uses an isolated database, local model fixture, synthetic accounts and headless Chromium. The teaching index test runs on a fresh isolated database with automatic index creation disabled. A separate local model check can exercise actual generation without external requests.
4. Private copies, worksheets and responses are persisted in MongoDB. Include the new collections in the deployment's existing backup, access and retention procedures. Closing an activity stops editing and does not delete its history.

## Live classroom tools, December 2026

Use the whiteboard **Menu** after joining a live class.

- **My board** opens a single private worksheet. A student can write, draw, type or add an equation while the shared board stays in view-only mode. Only that student and the assigned teacher can open the answer. The teacher's board stream, class notes and student replay exclude private worksheets.
- **Student boards** lists enrolled learners, who has started and how many items are in each answer. Select two names to compare. Selecting a third replaces the oldest selection. On portrait phones the answers stack to preserve legibility. While the panel is visible, the teacher checks the roster every 3.5 seconds and downloads only new revisions of selected answers.
- **Convert handwriting** reads selected ink, or the current page's ink when nothing is selected. Choose Text or Equation before correcting the preview. Use Replace ink to commit, Keep ink to cancel, or Undo to restore the original strokes. Recognition runs on the device. It targets spaced, printed Latin letters, digits and simple arithmetic. Connected cursive, fractions and complex notation need manual editing.
- **Smart shapes** in Pen settings straightens solid-pen lines and recognizes rectangles, ellipses, diamonds and upright triangles. It starts off, respects drawing permissions and leaves uncertain gestures as ink.
- **Replay lesson** has previous, next, play, pause, speed and a scrubber. The teacher can step through committed edits from the latest restore point, including erases and page changes. Next edits loads another batch of up to 100 commands. Students and lessons without edit history use visible objects in drawing order. This is a visual replay without audio or video. It never broadcasts replay actions.
- **Import PowerPoint** accepts PPT and PPTX up to 50 MB. Converted PDFs must fit 25 MB and 30 slides. Existing limits on total board size still apply. The pages are static and support annotations. Animations, embedded media and editable Office objects do not carry over. Use a PDF for exact layout if substitute fonts change line breaks.

### Saving and access

Private answers are stored in MongoDB in `class_session_practice_boards`, keyed by class, session and student. They are available in the live classroom only. They persist in the database after class and need the same retention and deletion handling as class records. A failed save stays in the open worksheet. Retry before leaving. A conflicting tab receives a warning and cannot overwrite the newer answer. Deliberately closing without saving discards local edits. Keep the board open until the Saved indicator appears.

### Operating the converter

The development and production Compose files include the internal `board-converter` service. Build and start it with the backend when rolling out these changes. A separate backend deployment must set `WHITEBOARD_CONVERTER_URL` to a private service origin. Keep port 8090 private. The container has no published host ports, a read-only root, bounded memory, disposable job directories in tmpfs and an internal-only network. It accepts one job at a time. Uploaded bytes pass through the configured classroom upload scanner. When conversion is busy or disabled, retry or use the PDF import path.

To check conversion locally, install headless LibreOffice Impress and run `node --test tests/operations/board-converter.test.cjs`. The classroom Playwright suite also uses this dependency to generate synthetic slides and import them through the authenticated API. It requires the isolated acceptance database.

## P2 classroom changes — 2026-12-16

- **Teacher video** appears in the lower-left corner of the whiteboard when the teacher is already broadcasting a camera. Drag it to a corner, select it to cycle positions or use the arrow keys. Hiding the preview only changes your own view. Choose **Use microphone only** during setup to start without video.
- **Subject templates** can be searched across subjects, including a perpendicular bisector construction. The slide manager searches slide titles, tags, typed text, formulas, labels and file names. Teachers can add suggested topics to a slide. Search across saved lessons uses the same text matching within the reader’s permitted boards.
- **Presentation mode** fits the slide around the camera and enlarges the laser. Use Hide or H to hide and restore tools, and Escape to exit. The board capture excludes the camera tile and toolbars.
- **Menu → Study notes** prepares an editable draft with key sentences, topics, formulas, worked examples and practice questions. It ranks sentences locally and uses rules for questions. It sends no lesson content to an external AI service. Handwriting and images appear in the slide copies without transcription. Review the draft before downloading the image-based PDF or confirming sharing in class Materials. Refresh after a board change to keep your edits and include the current slides.
- **Participants → Whiteboard activity** shows the teacher each student's committed edits, pen edits, slides touched and most recent edit. Reopen or refresh to update it. Moving a stroke can count as another edit. These counts measure board actions and should not be used to grade students.

## Implementation Status — 2026-10-27

This roadmap distinguishes implemented tools from remaining product work. Earlier readiness percentages were estimates, not release validation.

The shared whiteboard already includes pen styles, opacity, smoothing, stylus pressure, auto-close previews, editable matrices/tables, subject templates, page tags, previous-board restore, and raster/hybrid PDF export. The private conversion service imports PowerPoint decks through the PDF page renderer.

Reliability work covers guarded snapshot saves, synchronized page/history changes, fresh student board state, and laser visibility in canvas sharing. Regression coverage should include two connected boards, delayed saves, imported page backgrounds, read-only controls, and captured laser frames. Real classroom validation across target browsers, networks, and touch/stylus devices is still required.

## Highest-Impact Enhancements

### 1. Premium Pen System

Status: implemented; continue device and handwriting-quality validation.

- Dedicated, keyboard-accessible pen settings control.
- Solid, dashed, dotted, marker, pencil, and calligraphy styles.
- Width, opacity, smoothing, supported stylus pressure, and auto-close controls.
- Auto-close sensitivity and visual close preview.

Remaining work: validate handwriting feel and palm/touch behavior on the tablets used by teachers.

### 2. Editable Matrix and Table Editor

Status: implemented; continue classroom workflow validation.

- Canvas-native editable matrix/table objects with row, column, and cell controls.
- Matrix/vector presets and table styling.
- Move, resize, duplicate, delete, history, export, and session-memory support.

Remaining work: validate larger academic examples, keyboard cell navigation, and export fidelity.

### 3. Lesson Preparation and Reuse

Priority: P1

Current gap:

- Whiteboard memory exists, but teacher planning/reuse can become more structured.

Recommended features:

- Prepare board pages before class.
- Save board as reusable lesson template.
- Duplicate a lesson board across batches.
- Expand existing previous-board restore into selective page reuse.
- Extend existing page tags into reusable lesson organization.
- Pin today's agenda.
- Create lesson sections:
  - warm-up
  - concept
  - example
  - practice
  - homework

Teacher value:

- Reduces class setup time.
- Helps teachers reuse high-quality material.
- Makes recurring batches easier to manage.

### 4. Classroom Flow Controls

Priority: P1

Current gap:

- Whiteboard is powerful, but teacher-led pacing can improve.

Recommended features:

- Focus students on current page.
- Hide/reveal next page.
- Reveal solution step-by-step.
- Spotlight a selected board area.
- Spotlight a student attempt.
- Clear only student annotations.
- Save student attempt as a separate page.
- Timer for student whiteboard turn.

Teacher value:

- Better pacing.
- Better student attention.
- More classroom control during live problem solving.

### 5. Advanced Import and Export Polish

Priority: P1

Current gap:

- PPT and PPTX files import as ordered static slides. Embedded media and animation playback are outside this workflow.
- Raster and hybrid PDF modes exist; complex math/font fidelity still needs validation.

Remaining work:

- Check conversion fidelity with the fonts and representative decks used by teachers.
- Verify text selection, shapes, graphs, and raster backgrounds across existing hybrid PDF exports.

Teacher value:

- Easier lesson-material import.
- Cleaner notes export.
- Better post-class artifacts for students.

### 6. Student Participation Polish

Priority: P1

Current gap:

- Selective student control exists, but teacher management can become more classroom-friendly.

Recommended features:

- Queue whiteboard turns.
- Grant control with duration.
- Auto-revoke after timer.
- Compare teacher solution vs student attempt.
- Keep/clear student work per turn.
- Show student cursor/name clearly.
- Save attempt as class note or separate page.

Teacher value:

- More controlled participation.
- Less chaos during live problem solving.
- Better assessment and correction flow.

### 7. Subject-Specific Templates

Priority: P2

Recommended templates:

- Algebra solving layout.
- Calculus derivative/integral layout.
- Geometry construction layout.
- Probability tree layout.
- Statistics chart/table layout.
- Physics free-body diagram layout.
- Chemistry reaction/equation layout.
- Accounting ledger/table layout.
- Coding/flowchart layout.

Teacher value:

- Teachers start faster.
- Board feels built for education, not just drawing.

### 8. Search, Notes, and AI-Assisted Learning Artifacts

Priority: P2

Current gap:

- Search and study notes use typed content, including reviewed handwriting conversions. The model assists with math and quizzes. Study summaries still use local extraction.

Recommended features:

- Search text/equations inside board pages.
- Extract key formulas.
- Generate class summary.
- Generate homework questions.
- Generate solved-problem index.
- Generate topic tags automatically.
- Student-facing notes package:
  - board PDF
  - formulas
  - solved examples
  - homework

Teacher value:

- Better after-class value.
- Less manual note preparation.
- Stronger learning continuity.

### 9. Presentation Mode

Priority: P2

Recommended features:

- Full-stage board mode.
- Collapse toolbars while teaching.
- Bigger laser pointer.
- Clean page navigation.
- Quick reveal/hide controls.
- Teacher-only tool UI hidden from student capture where appropriate.

Teacher value:

- Cleaner student viewing experience.
- Better for recorded classes and large screens.

## Recommended Build Order

### P0: Immediate Teacher UX Gains

1. Premium pen dropdown.
2. Pen auto-close controls.
3. Editable matrix/table editor.

### P1: Classroom Productivity

1. Lesson preparation and reuse.
2. Classroom flow controls.
3. Student participation polish.
4. PPT/PPTX import and improved PDF export.

### P2: Differentiation and Intelligence

1. Subject-specific templates.
2. Presentation mode.
3. Full-text search.
4. AI summary, formula extraction, and homework generation.
5. Deeper whiteboard participation analytics.

## Acceptance Direction

The teacher whiteboard should feel like a live academic teaching workspace, not only a drawing canvas.

Success means:

- Teachers write naturally.
- Teachers prepare lessons faster.
- Teachers teach structured math/science/business topics cleanly.
- Students can participate without disrupting the class.
- Class notes become reusable learning material.
- The board remains compatible with existing whiteboard-as-video sharing, session memory, materials, recording, and controlled student access.


## Real Classroom Acceptance

### Contextual selection and text formatting

Selecting an object opens a floating toolbar beside it. Text selections expose font family, size, bold, italic, underline, alignment, line spacing, foreground color and background fill. Other selections expose applicable colors and object actions. Duplicate, delete, layer order and grouping reuse the existing board commands and permissions.

The text editor keeps its draft open while a teacher uses these controls. Done or Enter commits the draft; Shift+Enter inserts a new line, and Cancel discards draft changes. Ctrl/Cmd+B, I and U work while editing or selecting text. Arrow keys move between toolbar buttons; Escape returns focus to the editor or canvas. The toolbar wraps, stays within the canvas and reserves space for zoom controls on narrow screens. Neutral text and its underline follow the paper theme without changing the saved color; colored text and explicit fills retain their chosen colors.

Formatting is stored on each text element and travels through the existing upsert, history, snapshot and classroom synchronization paths. Older text retains its existing appearance. Undo and Redo preserve selection for objects that still exist; holding Space for a temporary pan also preserves the selection when returning to the select tool. PNG exports use the canvas renderer; hybrid PDF exports rasterize pages containing formatted text to preserve font appearance and layer order.

`whiteboard-selection.spec.ts` covers draft commit/cancel, permissions, multiple selections, canvas fonts, PDF rendering, synchronization, history and reload. `whiteboard-selection-acceptance.spec.ts` exercises a real teacher/student lesson, saved checkpoints, keyboard focus and light/dark desktop, tablet and phone layouts. Screenshots are written to `reports/p0-whiteboard/selection`.

This pass does not add rotation handles, rich text within a single text object, bulleted/numbered lists or clickable text links. Those remain separate interaction and document-model work.

The browser acceptance suite runs separate teacher/student Chromium contexts against the actual local NestJS API, Socket.IO gateway, MongoDB, Redis and in-process SFU. Camera/microphone inputs are synthetic; classroom requests and media forwarding are real. Component/unit regressions are separate from this acceptance coverage.

Coverage includes drawing and editing tool families, permission modes and student attempts, rendered student ink, teacher/student reconnect, checkpoints and previous-class restore, a 30-page/1,500-stroke board, imports/exports, presentation, static whiteboard video with a fresh receiver, and desktop/phone viewport checks. This does not replace hardware touch/stylus testing, a teacher usability study, cross-browser validation, staging network tests or a classroom load/soak test.

Run from the repository root after installing dependencies and building the backend and workspace packages. Use an isolated local database: the fixture rejects any database name other than `whiteboard_acceptance` on localhost. Ports 3340, 4440 and the fixture UDP range must be free. The suite creates temporary material storage and removes it after each stack stops.

```sh
docker run --rm -d --name whiteboard-test-mongo -p 127.0.0.1:27028:27017 --tmpfs /data/db mongo:7 --bind_ip_all
docker run --rm -d --name whiteboard-test-redis -p 127.0.0.1:16389:6379 redis:7-alpine --save '' --appendonly no

MONGODB_URI=mongodb://127.0.0.1:27028/whiteboard_acceptance \
REDIS_URL=redis://127.0.0.1:16389 \
JWT_ACCESS_SECRET=local-whiteboard-access-secret-only-0001 \
JWT_REFRESH_SECRET=local-whiteboard-refresh-secret-only-0001 \
npm run test:browser -- tests/browser/whiteboard-classroom-acceptance.spec.ts tests/browser/whiteboard-media-acceptance.spec.ts --project=chromium --workers=1

docker stop whiteboard-test-mongo whiteboard-test-redis
```

The secret values above are disposable local-test examples. Keep the two browser specifications sequential because they use the same local ports. Each run records board state, visible canvas evidence, media frame delivery, screenshots and failures under the configured Playwright output directory.
