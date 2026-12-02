# P0 discovery and booking UI

The P0 design pass covers shared visual foundations, the homepage, teacher discovery, public teacher profiles and the reservation/review screens. Student and teacher workspace navigation is covered by the [P1 workspace pass](p1-workspace-ui.md).

## Design foundations

`src/styles/_discovery.scss` supplies the shared discovery-page typography, 4/8-based spacing tokens, 46px controls, 10px control corners, 16px cards and keyboard focus treatment. `shared/ui-icon` provides a single SVG stroke treatment for navigation and discovery actions. Rose is the primary action color, green anchors teaching and selected states, coral indicates live or returned states, and amber is used for attention. Existing theme variables supply light and dark surfaces. The styles are scoped to the discovery journey so classroom controls and admin tables retain their established patterns.

The homepage has seven primary sections when no additional CMS content is published: search, current teacher previews, the learning journey, classroom preview, resources, teacher access and FAQs. The original long-form learning material remains in the resource library and product guides. Homepage previews show organic published profiles; paid marketplace placements retain their own surface and labels.

`shared/teacher-card` is used by the homepage and directory. It keeps identity, subjects, language, available lessons and actions in consistent positions. Photos use uploaded profile media with an initials fallback. Credentials are displayed as background information, not invented verification claims. Sponsored directory placements preserve their labels and existing event tracking. On mobile, the directory keeps search visible and collapses filtering controls behind an expanded-state button.

Public profiles place actual lesson options in a sticky desktop panel. On narrow screens the panel follows teacher identity, ahead of the longer background content. Unpublished biographies and missing introduction media do not create empty display panels. Profiles without individual availability can direct the visitor to published classes or other teachers. Optional availability errors offer a retry without hiding the public profile.

Reservation screens use explicit lesson/time/detail sections, a current total, a desktop summary panel and a compact mobile total. The original account, saved-billing, reservation, Stripe verification, invoice and refund behavior is retained. Offer links can select a published offer by query parameter; unknown IDs fall back to an actual catalogue offer.

## Availability previews

`GET /api/v1/bookings/previews?teacherIds=...` is a read-only, bounded discovery endpoint accepting at most twelve distinct valid teacher IDs. It returns only active, enabled, published and approved teachers. When bookings are disabled it returns no individual previews.

The endpoint uses batched teacher and active-offer reads plus a slot aggregation. It selects the earliest open slot in the same one-hour-to-180-day window as the existing public catalogue, with the associated offer's actual price and duration. It does not compare raw amounts across currencies or describe different-duration lessons as a single minimum price. Held, booked, cancelled and inactive-offer slots are excluded. No billing, student, order or private verification information is returned.

A preview is advisory. The existing server reservation and checkout checks remain authoritative for availability, price, offer version, payment and access. The public contract addition is compatible and does not change the classroom wire protocol.

Public lesson and class catalogues also expose an optional `bookingsAvailable` flag. The profile and reservation screens distinguish disabled reservations from unavailable paid checkout, while retaining free bookings when reservations are enabled. Older catalogue responses remain compatible.

## Verification and evidence

`tests/browser/discovery-ui-acceptance.spec.ts` exercises the real backend, catalogue and reservation flow. It checks preview visibility and bounds, disabled bookings, held-slot exclusion, offer query selection, mobile filters, empty profiles, light/dark mode, responsive layout and automated accessibility. Existing booking acceptance covers hosted-checkout handoff, provider verification, invoices and refunds; existing account acceptance covers saved-billing prefill and late-response editing protection.

Screenshots use explicitly synthetic acceptance teachers and offers. Production renders the actual published data. Evidence is stored under the ignored `reports/product-usability/discovery/<browser>/` directory and uploaded with the existing CI usability evidence. These browser checks do not replace physical-device and assistive-technology signoff.

For a separate built output, set `DISCOVERY_UI_BUILD` to its browser directory and `DISCOVERY_UI_OUTPUT` to a separate evidence directory. This allows a final design review without replacing assets being served by another acceptance run.

Validated builds cover the web frontend, desktop frontend and backend, with the public contract baseline checked. Regression runs passed 900 backend tests and 271 frontend tests. The final discovery acceptance passed in Chromium, Firefox and WebKit, including the mobile filter keyboard check and all six layout/theme combinations per screen. Finance acceptance passed in all three engines.

The broader account, billing, reservation, content and usability suite covered 25 passing cases; its two non-Chromium native-zoom cases are intentionally skipped. One WebKit profile case exceeded its four-minute budget while another screenshot suite ran concurrently. It passed in 1.8 minutes on an isolated rerun with the original timeout and assertions intact. Run the broad suite serially as configured in CI.
