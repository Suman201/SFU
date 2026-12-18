# Public website content

The English public website includes a learning journey on the home page and guides at `/how-it-works`, `/for-teachers`, `/classroom` and `/pricing`. About, Help, FAQ and Contact provide product context, troubleshooting and clear routes to assistance. The FAQ supports keyword searches across questions and answers. Each guide has topic navigation and page metadata. `/resources` adds ten original learner and teacher articles, including worked mathematics and coding examples, language practice, exam revision, teacher selection, lesson preparation, study routines, profile writing, lesson planning and whiteboard teaching. The homepage highlights subject search, published teacher previews, a classroom example and selected resources. Its shorter P0 layout links to the full worked examples in the resource library. See `p0-discovery-ui.md` for the discovery and booking design. The FAQ contains 32 questions.

## Editing and publication

Curated defaults live in `apps/frontend/src/app/features/content/public-content.ts`. The homepage content lives in the landing component and template. `resource-index.ts` contains lightweight discovery metadata shared with the homepage; full article bodies in `learning-resources.ts` remain in the lazy public-page bundle. Each `/resources/:slug` article can be replaced by a published English CMS page using the same slug. Resource guides use an individual page title and description, a return link to the library and related reading. A published CMS page with the matching slug and English locale takes precedence over the default page, including its sections and SEO metadata. A draft does not replace a public page. Custom published pages are not combined with defaults, so editorial decisions remain authoritative.

Content changes should keep internal links, topic anchors and instructions consistent with the actual UI. Internal CMS links support query parameters and fragments. FAQ blocks render as keyboard-accessible disclosure controls; step-by-step blocks render as ordered instructions. Images, other CMS block types and the existing contact submission flow remain supported.

## Claims and policies

Describe the published lesson offer rather than inventing platform-wide prices, subscription tiers, free trials, outcome guarantees, teacher fees or refund windows. Do not add testimonials, user counts, response times or credential claims without evidence. Recording access depends on recording, publication and account access. Google and Apple sign-in are available only where configured. Teacher onboarding currently starts by contacting the team.

Completed lessons provide private **Ask the teacher** questions. Student Support is for class access, recording and other learning issues; selecting the related class gives the request context. Account and payment problems can be sent through Contact us.

Original Terms, Privacy and Refund drafts live in `public-policies.ts`. They explain current platform behavior, including the recorded individual-booking cancellation deadline and the remaining refundable amount. They do not invent a universal refund window, a bank arrival deadline, a governing jurisdiction or the operator’s legal identity. Until a policy is published through CMS, these pages carry an explicit draft notice. Before live sales, confirm the operator’s legal identity, address and direct contact channel, target markets and any eligibility/guardian requirements, processing locations/provider inventory and retention arrangements, and applicable legal and commercial terms. Publish the reviewed policy through CMS; published policies do not carry the built-in draft notice.

## Business content review — 4 December 2026

The customer-facing delivery guide at `/lesson-delivery` explains the online service, the difference between a reservation and verified payment, account-based access, joining at the confirmed time, changes, recordings and delivery problems. Pricing explains original payment currencies, separate currency totals and the distinction between invoices and class-payment receipts. Contact now includes purchase complaints, further-review requests, privacy requests and the meaning of a submission acknowledgement. Policy actions lead to the relevant instructions, and Contact has a direct form anchor.

These instructions follow the existing product. They do not introduce a refund window, response-time promise, shipping service, minimum age, teacher commission or guarantee of recording access. The existing policy drafts remain visibly labelled; a content change does not adopt them as final business terms.

The operator must supply the following facts before the business policies can be finalized and published. Do not infer them from the Git author, the product name, sample users or a similarly named business.

| Required fact or decision | Used in |
| --- | --- |
| Legal operator name, trading-name relationship, country and public business/contact address | Terms, Privacy, About, Contact and invoice issuer details |
| Monitored support/privacy email and any public phone/contact hours | Contact page, complaints, privacy requests and policy contact sections |
| Markets served, minimum learner age and any guardian/account arrangement | Eligibility, Terms and young-learner privacy information |
| Hosting/communications/storage providers, processing locations and approved retention/deletion rules | Privacy notice and recording information |
| Seller/contracting-party relationship, applicable cancellation/refund terms and teacher commercial arrangements | Terms, published offers, Refund policy and teacher onboarding |
| Reviewed policy versions, adoption date and any applicable jurisdiction-specific clauses | CMS publication of Terms, Privacy and Refund policies |

Published teacher profiles and course offers also need actual subjects, levels, teaching languages, format, duration, price/currency, schedule/time zone, prerequisites and cancellation details. Use verified credentials and current availability; no fictional profile, testimonial, course or price is added by this pass.

Editorial references checked on 4 December 2026: [Stripe's website checklist](https://docs.stripe.com/get-started/checklist/website), particularly product description, payment currency, direct customer contact and fulfillment policies; and the [ICO privacy-information guidance](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/the-right-to-be-informed/what-privacy-information-should-we-provide/), for a privacy-notice information inventory. The ICO source is UK guidance; it does not establish which law governs this operator.

## Verification

`tests/browser/public-content-acceptance.spec.ts` runs in the account browser suite in Chromium, Firefox and WebKit. It uses an isolated real backend to verify CMS draft/publication precedence and a synthetic contact inquiry. It checks FAQ searching and keyboard disclosure, topic navigation, resource-library and article journeys, internal query/fragment links, individual article metadata, header spacing at intermediate widths, responsive layout and automated WCAG checks in light and dark themes. Every resource article is rendered in all three browser engines.

Actual screenshots are saved under the ignored `reports/product-usability/content/<browser>/` directory and included in CI evidence. Automated accessibility checks do not replace the existing physical-device and assistive-technology checks in the release checklist.

Validated locally on 4 December 2026: the production frontend build, all 280 frontend unit tests, and all three public-content browser walkthroughs passed. Each engine reviewed 24 public pages in desktop/light and phone/dark layouts with automated accessibility and overflow checks. The walkthroughs also verified the delivery-to-contact journey, complaint/privacy topic anchors, direct form navigation, real contact persistence and draft/published policy behavior. Public contract and release-documentation checks passed. The operator facts listed above remain outstanding; these results do not adopt the policy drafts.

## Public entry-page design — 9 December 2026

Home now uses a shorter introduction and three-step journey, stronger teacher photo/price presentation and a compact resource section. The classroom image is an actual screenshot of the current public whiteboard with a worked algebra example, saved as `sapiovian-classroom-v2.png`; it is an illustrative lesson rather than a customer testimonial. How it works remains the full practical guide linked from the short homepage journey.

About has an individual layout for the platform purpose, a concrete teaching example and the approach to useful lessons. No founder biography, legal operator identity, team portrait or public email has been inferred. Approved team and business details can be published through an About CMS page; authored page content replaces the built-in story and example image.

Contact places the form before the longer guidance. Name, email, topic and message are the initial controls. Subject and phone remain optional additional details. When subject is omitted, the frontend sends the selected topic label as the required API subject. The existing backend categories and submission contract are unchanged. Inline validation focuses the first invalid field, in-flight submission is disabled, and a failed request preserves the enquiry. Complaint and privacy instructions use native disclosures that also open through their existing fragment URLs. Confirmation still gives the contact reference without promising a response deadline.

`public-entry-pages-acceptance.spec.ts` checks the three pages at desktop and phone widths in both themes, verifies actual booking previews and the product screenshot, exercises validation, failed-send recovery and real contact persistence, and checks About CMS publication precedence. The existing public-content walkthrough continues to cover all guides, policies, topic links, FAQs and authored CMS content.

Validated on 9 December 2026: production web and shared desktop renderer builds, frontend lint and 303 frontend unit tests passed. The new three-page journey passed in Chromium, Firefox and WebKit, with twelve theme/viewport captures per engine. The full 24-page public-content walkthrough also passed in Chromium after the shared rendering changes. These checks verify the website and shared renderer; they do not establish complete native desktop, physical-device or screen-reader coverage.

## Subject and location guides

The directory and footer link to `/subjects` and `/locations`. The first edition covers mathematics, English, coding, Python, physics, chemistry, biology and French. It covers the United Kingdom, Germany, France, Spain, Italy and Ireland as teaching markets. Content remains in English.

A location means the teacher has selected the market in their public teaching profile. It does not establish residence, credentials, local syllabus experience or an in-person service. Regional pages label the reference city for displayed times. A public profile or booking uses the visitor’s device time zone.

To add a guide, update the reviewed keys in `packages/contracts/src/profile.ts`, subject matches in `apps/backend/src/profiles/teacher-guides.ts` when applicable and the exercise, example and related resource in `apps/frontend/src/app/features/discovery/guides.ts`. Check the public contract baseline after a key change. Use the editor’s existing supported market codes. Give every page a different learning task. Keep search terms and arbitrary subject and location combinations out of the index.

The server lists a guide in the sitemap only if a matching public, active and approved teacher exists. A guide with no teachers retains its example, contact link and alternative choices with a noindex directive. Unknown guide URLs return 404. A directory outage returns 503 and a retry action.
