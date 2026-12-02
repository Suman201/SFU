# Public website content

The English public website includes a learning journey on the home page and guides at `/how-it-works`, `/for-teachers`, `/classroom` and `/pricing`. About, Help, FAQ and Contact provide product context, troubleshooting and clear routes to assistance. The FAQ supports keyword searches across questions and answers. Each guide has topic navigation and page metadata. `/resources` adds ten original learner and teacher articles, including worked mathematics and coding examples, language practice, exam revision, teacher selection, lesson preparation, study routines, profile writing, lesson planning and whiteboard teaching. The homepage highlights subject paths, a worked fractions example and selected resources. The FAQ contains 32 questions.

## Editing and publication

Curated defaults live in `apps/frontend/src/app/features/content/public-content.ts`. The homepage content lives in the landing component and template. `resource-index.ts` contains lightweight discovery metadata shared with the homepage; full article bodies in `learning-resources.ts` remain in the lazy public-page bundle. Each `/resources/:slug` article can be replaced by a published English CMS page using the same slug. Resource guides use an individual page title and description, a return link to the library and related reading. A published CMS page with the matching slug and English locale takes precedence over the default page, including its sections and SEO metadata. A draft does not replace a public page. Custom published pages are not combined with defaults, so editorial decisions remain authoritative.

Content changes should keep internal links, topic anchors and instructions consistent with the actual UI. Internal CMS links support query parameters and fragments. FAQ blocks render as keyboard-accessible disclosure controls; step-by-step blocks render as ordered instructions. Images, other CMS block types and the existing contact submission flow remain supported.

## Claims and policies

Describe the published lesson offer rather than inventing platform-wide prices, subscription tiers, free trials, outcome guarantees, teacher fees or refund windows. Do not add testimonials, user counts, response times or credential claims without evidence. Recording access depends on recording, publication and account access. Google and Apple sign-in are available only where configured. Teacher onboarding currently starts by contacting the team.

Completed lessons provide private **Ask the teacher** questions. Student Support is for class access, recording and other learning issues; selecting the related class gives the request context. Account and payment problems can be sent through Contact us.

Original Terms, Privacy and Refund drafts live in `public-policies.ts`. They explain current platform behavior, including the recorded individual-booking cancellation deadline and the remaining refundable amount. They do not invent a universal refund window, a bank arrival deadline, a governing jurisdiction or the operator’s legal identity. Until a policy is published through CMS, these pages carry an explicit draft notice. Before live sales, confirm the operator’s legal identity, address and direct contact channel, target markets and any eligibility/guardian requirements, processing locations/provider inventory and retention arrangements, and applicable legal and commercial terms. Publish the reviewed policy through CMS; published policies do not carry the built-in draft notice.

Drafting references: [Stripe website checklist](https://docs.stripe.com/get-started/checklist/website) for purchase descriptions, currency, fulfillment policies and direct contact channels; [ICO transparency guidance](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/) for the information a privacy notice should explain. These are reference guidance, not a determination of the law applicable to this business.

## Verification

`tests/browser/public-content-acceptance.spec.ts` runs in the account browser suite in Chromium, Firefox and WebKit. It uses an isolated real backend to verify CMS draft/publication precedence and a synthetic contact inquiry. It checks FAQ searching and keyboard disclosure, topic navigation, resource-library and article journeys, internal query/fragment links, individual article metadata, header spacing at intermediate widths, responsive layout and automated WCAG checks in light and dark themes. Every resource article is rendered in all three browser engines.

Actual screenshots are saved under the ignored `reports/product-usability/content/<browser>/` directory and included in CI evidence. Automated accessibility checks do not replace the existing physical-device and assistive-technology checks in the release checklist.
