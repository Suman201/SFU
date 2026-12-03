# Admin usability completion

This pass builds on the shared admin workspace and permission-aware controls. It keeps the existing English interface, palette, APIs and access roles.

## Staff experience

- Desktop and mobile navigation move keyboard focus into the destination workspace. Filter/query updates retain the active control. Module names stay available to assistive technology when the sidebar is collapsed. Page titles identify the current module and authentication state.
- The mobile drawer traps keyboard focus, supports Escape, restores page scrolling, and moves focus to the current module when resized into the desktop sidebar. Clearing module search returns focus to the search field. The background skip link is inert while the drawer is open.
- Class-group and enrollment creation panels focus the first available field and return focus to the creation trigger after completion or closure. Native fields have persistent visible labels; navigation search uses readable phone text.
- Course, class-group and enrollment forms explain invalid submissions in a linked error summary. Links focus the relevant native input or named record picker. Invalid fields receive an associated description; pre-existing descriptions are restored when corrected. Validation, permissions and writes remain owned by the original forms and backend.
- The populated class-group calendar starts in list view on phones, exposes the selected view to assistive technology, and keeps event text readable for dates outside the current month. Selected view controls use the existing high-contrast green tokens.
- Signed-in staff denied access receive a permission-specific explanation and a route back to a module their role permits. Switching accounts signs out and opens the login page. Accounts with no permitted landing module receive no looping return link.
- Permitted teaching deep links and skip targets retain access when the URL includes a fragment. Financial and staff routes continue to require their own permissions.

## Automated staff walkthroughs

`npm run test:admin:browser` covers Chromium, Firefox and WebKit. The added real-backend journey signs in, searches users, follows keyboard navigation, corrects missing form fields, creates a course/class group, enrolls a student, updates the course and exercises limited-access recovery. It also checks drawer focus, resize behavior, named tables, light/dark presentation and phone reflow. All records are synthetic and use the isolated admin test services.

The Chromium-only zoom check changes the browser's own Page zoom setting to 200% in a temporary browser profile. It checks dashboard, users, bookings, staff, class groups and enrollments in both themes, including invalid creation forms and keyboard navigation. Firefox and WebKit retain the responsive/keyboard checks; their native 200% zoom still requires manual validation.

Actual screenshots are saved under `reports/admin-ci/usability/`, including native zoom evidence. Native zoom captures use Chromium's rendered content dimensions so CSS-sized clips do not crop the enlarged page. CI collects these with existing admin reports and traces.

The shared browser presentation helper now allows a rendered theme change to paint before collecting its active transitions. Shape placement checks use the canvas locator's hit testing after the shape library closes. These changes retain the existing contrast, geometry and shape-property assertions while addressing the two Chromium failures observed in the preceding product CI run.

## Remaining human validation

These automated walkthroughs do not constitute observations of real staff or tests with physical hardware and assistive technology. A staff owner should complete sign-in, user search, course/class-group creation, enrollment, financial review and permission recovery on real phone/tablet hardware and with VoiceOver or NVDA. Safari/Firefox native 200% zoom also remains a human check. No manual item is marked complete by viewport emulation or an accessibility scan.

## Local verification — 3 December 2026

- Production admin build and all 23 admin unit tests passed.
- The full admin suite passed 28 browser checks across Chromium, Firefox and WebKit. The two expected skips are native zoom in Firefox/WebKit, as described above.
- After the final creation-form spacing change, all four applicable usability checks passed again across those engines, with the same two native-zoom skips.
- The admin page inventory passed: 31 destinations, 62 light/dark layouts, no automated accessibility violations and no unexpected page errors.
- Both preceding product-CI regressions passed in all three engines: six focused shape-placement and library-presentation checks.
- Public contract drift and release-documentation checks passed. No database migration, new credential or service is required by this change.

The [product/admin workflow](https://github.com/Suman201/SFU/actions/workflows/admin.yml) runs these admin checks on pushes to main. Local results do not imply that a subsequent hosted CI run has completed or that the human checks above have been signed off.
