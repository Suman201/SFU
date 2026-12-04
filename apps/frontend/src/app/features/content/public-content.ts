import type { CmsLink, CmsPage, CmsPageBlock } from '@native-sfu/contracts';
import { RESOURCE_CONTENT } from './learning-resources';
import { PUBLIC_POLICIES } from './public-policies';

export interface PublicContentPage {
  title: string;
  summary: string;
  body: string;
  pageType: CmsPage['pageType'];
  eyebrow?: string;
  notice?: string;
  seo?: CmsPage['seo'];
  parent?: CmsLink;
  sections: CmsPageBlock[];
  actions?: CmsLink[];
}

const link = (label: string, url: string): CmsLink => ({ label, url });
const section = (blockId: string, title: string, body: string, items: NonNullable<CmsPageBlock['items']> = [], type: CmsPageBlock['type'] = 'feature_grid'): CmsPageBlock => ({ blockId, type, title, body, items });
const question = (title: string, body: string) => ({ title, body });
/** Curated public guidance used when no published CMS page exists. Published pages remain authoritative. */
export const PUBLIC_CONTENT: Record<string, PublicContentPage> = {
  about: {
    title: 'Learning works better when you can work through it together.',
    summary: 'Sapiovian brings teacher discovery, live lessons and the work between classes into one learning space.',
    eyebrow: 'About Sapiovian', pageType: 'page',
    body: 'Finding a teacher is only the beginning. Students also need a clear way to book, a place to ask questions during a lesson, and a way to return to the work afterward. Teachers need tools for explaining an idea, organizing their classes and supporting the next step.\n\nSapiovian connects those parts of online learning. Browse public teacher profiles, explore their available lessons and use a live classroom built around video, conversation and a shared whiteboard. Your dashboard brings together the classes and learning resources you can access.',
    actions: [link('Find a teacher', '/teachers'), link('See how learning works', '/how-it-works')],
    sections: [
      section('learning-journey', 'Support for the whole lesson', 'A useful online learning experience starts before the call and continues after it ends.', [
        { title: 'Make an informed choice', body: 'Read a teacher’s background, subjects and teaching languages. Look at the published lesson options and any demo material, then compare the schedule, duration and price with your needs.' },
        { title: 'Make ideas visible', body: 'Talk through a problem, draw a diagram or annotate teaching material together. Teacher controls keep participation appropriate to the class, whether students are listening, discussing or working on the board.' },
        { title: 'Continue with context', body: 'Revisit shared resources, complete assigned work and ask a private question connected to a class. Recordings appear when the teacher records and publishes them, subject to your access.' },
      ]),
      section('who-it-is-for', 'For learners and the people who teach them', 'The platform supports individual lessons and classes with a shared schedule. The options you can book depend on what each teacher has published.', [
        { title: 'Students', body: 'Bring a topic, a question or a learning goal. Use teacher profiles to find a suitable starting point and keep your bookings, class work and follow-up questions together.' },
        { title: 'Teachers', body: 'Present your teaching experience, organize lesson offers and availability, prepare a whiteboard and manage class resources. Your teaching workspace also provides access to eligible earnings and payout information.' },
      ]),
      section('learning-principles', 'What a useful lesson should make clear', 'The platform brings the practical pieces together; the learning goal gives them a purpose.', [
        { title: 'A starting point you can explain', body: 'A teacher can work more precisely with an attempted example than with a broad label such as “I find this subject hard”. Bring the last step you understand and the point where you get stuck.' },
        { title: 'A chance to try the idea', body: 'An explanation becomes easier to assess when you attempt a related task. Use the classroom to show your reasoning and ask why a particular step is needed.' },
        { title: 'A next step you can start', body: 'Leave with a specific piece of practice, a resource to review or a question to resolve. Your completed lesson keeps the available material and private questions connected to that class.' },
      ]),
      { blockId: 'learning-guides', type: 'cta', title: 'Make a useful start before you book', body: 'Our learning resources include teacher selection, lesson preparation, study routines and worked examples. Teacher guides cover writing a profile, planning a class and explaining with the shared whiteboard.', links: [link('Browse learning and teaching guides', '/resources')] },
      section('clear-expectations', 'Clear expectations help everyone', 'Before you choose a lesson, check the details that matter to you: the teaching language, level, schedule, class format, total payable amount and applicable cancellation terms. A profile or listing helps you assess fit; it is not a promise of a particular result. Progress also depends on preparation, attendance and practice.', [], 'rich_text'),
      { blockId: 'explore', type: 'link_list', title: 'Get to know the platform', items: [
        { title: 'Inside the classroom', body: 'See the tools for explaining, practicing and sharing work.', label: 'Explore classroom tools', url: '/classroom' },
        { title: 'Understanding payments', body: 'Know what to check before checkout and where to find billing documents.', label: 'Read the pricing guide', url: '/pricing' },
        { title: 'Teaching on Sapiovian', body: 'Learn about teacher access and preparing your teaching workspace.', label: 'Read the teacher guide', url: '/for-teachers' },
      ] },
    ],
  },
  'how-it-works': {
    title: 'From finding a teacher to your next learning step.',
    summary: 'A guide to choosing a lesson, confirming your booking and getting value from the time you spend learning.',
    eyebrow: 'How it works', pageType: 'page',
    body: 'Start with what you want to understand or practice. You can explore public teacher profiles before creating an account. Sign in as a student when you are ready to book or enroll, then use your learning dashboard to manage the classes you can access.',
    actions: [link('Explore teachers', '/teachers'), link('Create a student account', '/register')],
    sections: [
      section('choose', '1. Choose a teacher and lesson', 'A useful match is about the lesson you need as well as the teacher’s subject knowledge.', [
        { title: 'Describe your goal', body: 'Search for a subject, skill or teacher. Think about your current level, the topic you find difficult and whether you want regular practice or help with a particular question.' },
        { title: 'Read the profile', body: 'Compare teaching background, languages, lesson descriptions and any published demonstration. Check that the lesson is appropriate for your level instead of choosing on price alone.' },
        { title: 'Check the practical details', body: 'Review the class format, duration, available dates and time zone. For a class with several students, check the schedule and enrollment details before joining.' },
      ], 'rich_text'),
      section('book', '2. Book and check your confirmation', 'Individual bookings and class enrollments have their own details. Follow the action on the teacher’s offer or class listing.', [
        { title: 'Review before checkout', body: 'Check the teacher, lesson, date, time zone and final amount. A preferred display currency can help you compare offers; the checkout currency identifies the currency you will pay.' },
        { title: 'Complete payment when required', body: 'Paid bookings use Stripe hosted Checkout. Follow the payment instructions there and return to Sapiovian to check the booking status. Returning from checkout alone does not confirm payment.' },
        { title: 'Keep the booking details', body: 'Open My bookings for an individual booking, or your learning dashboard for enrolled classes. If payment is still pending, check the existing order before starting another payment.' },
      ], 'rich_text'),
      section('prepare', '3. Arrive ready to learn', 'Use a computer with a current supported browser and a reliable internet connection. Have headphones available if your speakers cause echo.', [
        { title: 'Check devices and permissions', body: 'Test your microphone, speakers and camera. Allow browser access when prompted, select the correct devices and close other applications that are using them.' },
        { title: 'Bring a specific starting point', body: 'Have your notes, assignment or example problem ready. Tell the teacher what you have already tried so the lesson can focus on the next useful step.' },
        { title: 'Join from your account', body: 'Open the scheduled class from the account you used to book or enroll. Access depends on your enrollment and the class state; a shared link does not replace enrollment.' },
      ], 'rich_text'),
      section('first-lesson-goal', 'Bring a goal your teacher can work with', 'Use a short learning brief to make your starting point clear.', [
        { title: 'The topic', body: 'Name the subject and the task: adding fractions, introducing yourself in a conversation or tracing a loop. Include the course level or assessment topic when relevant.' },
        { title: 'Your attempt', body: 'Show what you tried and identify the first unclear step. An incomplete attempt can still help the teacher understand where to begin.' },
        { title: 'The next useful result', body: 'Describe something you want to be able to explain or do independently. Review the task with the teacher and adjust it to the actual lesson time.' },
      ]),
      section('learn', '4. Participate in the lesson', 'Use video and chat to ask questions. The shared whiteboard lets your teacher explain with handwriting, shapes, equations and teaching material. Students can contribute when the teacher enables the relevant controls. If a tool is unavailable, ask the teacher to check participation permissions.', [], 'rich_text'),
      section('continue', '5. Keep working after class', 'Return to your learning dashboard for completed classes. Open the lesson recap to review available material and assigned work. Use “Ask the teacher” there to send a private follow-up question linked to that lesson. Include the example or step you are stuck on. Recordings are available only when recorded, published and accessible to your account.', [], 'rich_text'),
      { blockId: 'next', type: 'cta', title: 'Need help with a particular step?', body: 'Our help center covers sign-in, booking status, classroom devices and finding materials after class.', links: [link('Open the help center', '/help'), link('Read common questions', '/faq')] },
    ],
  },
  'for-teachers': {
    title: 'Bring your teaching into one organized workspace.',
    summary: 'Present your experience, plan your lessons and support students before, during and after live classes.',
    eyebrow: 'For teachers', pageType: 'page',
    body: 'Sapiovian combines a public teaching profile with scheduling, live classroom tools, learning resources and eligible earnings information. Teacher access starts with our team. If you already have a teacher account, sign in to prepare your profile and manage your classes.',
    actions: [link('Contact us about teaching', '/contact-us'), link('Teacher login', '/teacher/login')],
    sections: [
      section('get-started', 'Prepare to teach', 'Use your first contact with the team to explain what you teach and the kind of lessons you want to offer.', [
        { title: 'Introduce your teaching', body: 'Share your subject areas, teaching languages, experience and intended student level. Ask about account access, profile review and the commercial terms that apply to your teaching.' },
        { title: 'Build a useful profile', body: 'Add a clear introduction, relevant background and lesson descriptions. Complete the requested profile or verification steps in your account. Keep private identity documents out of your public biography.' },
        { title: 'Make the offer clear', body: 'Specify the lesson’s purpose, format and duration. Keep your availability and time zone accurate, and review the price and booking details a learner will see.' },
      ], 'rich_text'),
      section('teaching-workspace', 'Tools for everyday teaching', 'Keep the practical work around a lesson connected to the class.', [
        { title: 'Schedule and organize', body: 'Manage available times and class groups, review upcoming sessions and use your calendar to plan. Check time zone labels when arranging lessons with students in another region.' },
        { title: 'Explain with a shared board', body: 'Draw, type, add shapes and work with equations, graphs, tables or imported material. Use separate pages for examples and exercises, then choose when students can edit.' },
        { title: 'Guide participation', body: 'Use class settings to control the tools students can access. Move between explanation and discussion as the lesson requires, while keeping the teaching content readable.' },
        { title: 'Share the next step', body: 'Provide resources and assignments linked to the class. When you record a lesson, review its availability and publish it for the students who should have access.' },
        { title: 'Answer with context', body: 'Review private post-class questions in your class workspace. Use teacher Support for class-related support requests. Ask students to identify the problem and the step they tried so your response can address the actual difficulty.' },
        { title: 'Review earnings', body: 'Use your earnings workspace for eligible earnings and payout information. Payment, refund and payout states are separate; a student’s purchase does not mean a payout has already completed.' },
      ]),
      section('teaching-formats', 'Plan for the format you offer', 'Your participation plan should fit the number of learners and the purpose of the lesson.', [
        { title: 'Individual lessons', body: 'Use the learner’s own example to identify a starting point. Adjust the explanation and practice task to what the learner shows, and close with a specific independent next step.', label: 'Read the lesson planning guide', url: '/resources/plan-your-first-online-class' },
        { title: 'Classes with a shared schedule', body: 'Explain the level, schedule and preparation requirements clearly. Decide how students will respond, when to enable board editing and how to check understanding across the class.', label: 'Explore whiteboard teaching patterns', url: '/resources/teach-with-a-shared-whiteboard' },
      ]),
      { blockId: 'teacher-profile-writing', type: 'cta', title: 'Help learners understand your offer', body: 'Write a profile that connects your experience to the learners and subjects you teach. Include the lesson approach and practical details a student needs to make a decision. Our profile guide includes an adaptable example and a publication checklist.', links: [link('Read the teaching profile guide', '/resources/teacher-profile-guide')] },
      section('first-lesson', 'A checklist for your first lesson', 'Prepare a short introduction, one worked example and an exercise the student can attempt. Test your devices, open the teaching material and check your board pages before the class. At the end, recap what the student can now do and set a specific next task.', [], 'rich_text'),
      section('teaching-expectations', 'Set expectations before students book', 'Explain prerequisites, who the lesson suits and any preparation required. Keep claims about qualifications and outcomes accurate. Confirm the applicable fees, cancellation rules, recording expectations and payout arrangements with the team; this guide does not set those commercial or policy terms.', [], 'rich_text'),
      { blockId: 'teacher-resources', type: 'cta', title: 'Explore before you teach', body: 'Try the standalone whiteboard and read the classroom guide to become familiar with the tools. The live class adds enrollment checks and teacher-controlled participation.', links: [link('Try the whiteboard', '/whiteboard'), link('Read the classroom guide', '/classroom')] },
    ],
  },
  classroom: {
    title: 'A classroom for explaining ideas and working on them.',
    summary: 'Video, conversation and a shared whiteboard keep the lesson focused on the topic you are learning.',
    eyebrow: 'Inside the classroom', pageType: 'page',
    body: 'Some ideas are easier to understand when you can see each step. Sapiovian’s classroom combines live communication with a board for examples, diagrams and practice. The teacher decides which participation tools students can use during the class.',
    actions: [link('Try the whiteboard', '/whiteboard'), link('Find a teacher', '/teachers')],
    sections: [
      section('live-tools', 'Learn through conversation and visible steps', 'Use the tools that help the explanation, from a quick sketch to a prepared sequence of examples.', [
        { title: 'Video, audio and class chat', body: 'Ask a question aloud or write it in chat. Choose the correct microphone and camera in device settings, and use headphones if sound from your speakers causes echo.' },
        { title: 'Drawing and lesson pages', body: 'Write freehand, highlight an important step and keep examples on separate pages. Pages help a teacher move between the explanation and student practice without crowding one canvas.' },
        { title: 'Shapes and connected diagrams', body: 'Build diagrams with basic shapes, arrows, callouts and flowchart symbols. Adjust labels, fill and borders, and connect shapes to show relationships in a process or concept.' },
        { title: 'Mathematical content', body: 'Work with equations, graphs, matrices and tables alongside handwritten working. A teacher can combine a formal expression with an annotated example on the same board.' },
        { title: 'Teaching material', body: 'Bring images or PDF material onto the board and annotate the relevant part. Import and export tools support preparing work and taking a copy where the available controls permit it.' },
        { title: 'Participation controls', body: 'Students can draw or use other tools when the teacher gives access. A view-only board may be intentional while the teacher explains; ask before treating it as a technical fault.' },
      ]),
      section('classroom-examples', 'What working together can look like', 'Choose tools to support the explanation and give the learner a clear task.', [
        { title: 'Mathematics: connect a drawing and equation', body: 'Represent the same whole in halves and quarters, then connect the diagram to 1/2 = 2/4. Work through an addition and invite the learner to explain a related example.', label: 'Read the mathematics guide', url: '/resources/learning-mathematics-online' },
        { title: 'Languages: practice a conversation', body: 'Keep a short phrase bank visible, attempt a realistic speaking task and review a few useful corrections. Change a detail and try the conversation again.', label: 'Read the language practice guide', url: '/resources/language-conversation-practice' },
        { title: 'Coding: trace a small program', body: 'Write the starting values in a table, follow the changes through a loop or branch and compare the trace with the actual result in the learner’s own coding environment.', label: 'Read the coding lesson guide', url: '/resources/learning-coding-online' },
      ]),
      section('classroom-preparation', 'Before you join', 'Use a current supported browser on a computer, allow microphone and camera permissions, and check that your devices work. Keep the lesson material nearby. If the connection is unstable, reducing unnecessary camera use may help while you continue listening to the lesson.', [], 'rich_text'),
      section('classroom-access', 'Your account determines access', 'Join from the student account enrolled in the class. Teachers manage participation and class availability. Recording and resource access are also tied to the class and your account, so forwarding a page address does not grant another person access.', [], 'rich_text'),
      section('classroom-after', 'When the live session ends', 'Go back to your learning dashboard for completed classes and available resources. Look for assigned work and any recording the teacher has published. If you are unsure about an explanation, open the completed lesson and send a private question using “Ask the teacher”. Say which example or step you need help with.', [], 'rich_text'),
      { blockId: 'classroom-help', type: 'cta', title: 'Something not working?', body: 'Check devices, browser permissions and enrollment before trying to join again. The help center provides practical steps for common classroom problems.', links: [link('Troubleshoot classroom access', '/help#classroom-help'), link('Read the learning guide', '/how-it-works')] },
    ],
  },
  'lesson-delivery': {
    title: 'Know how your lesson will be delivered.',
    summary: 'What you receive when you book, where to find your class and how to get help if something goes wrong.',
    eyebrow: 'Lesson delivery and access', pageType: 'page',
    body: 'Sapiovian lessons are delivered online. There is no physical shipment. Your offer identifies the teacher, lesson format, duration and schedule; your account brings together the booking or enrollment and the class tools available to you.\n\nA lesson takes place at its confirmed scheduled time. Completing payment does not start a class or make a recording immediately available. Before purchasing, review the offer, final price and currency, time zone and cancellation terms.',
    actions: [link('Find your booking', '/bookings'), link('Get help with class access', '/help#classroom-help')],
    sections: [
      section('included', 'Understand what is included', 'Read the specific offer before deciding. The lesson description is the reference for what you are purchasing.', [
        { title: 'Individual lessons', body: 'An individual booking reserves the teacher and time described in the offer. Check the subject, intended level, length and any preparation the teacher requests.' },
        { title: 'Classes with a shared schedule', body: 'An enrollment relates to the class group and sessions described in that offer. Check the number of sessions and schedule rather than assuming it is the same purchase as an individual booking.' },
        { title: 'Materials and recordings', body: 'Use the resources and assignments the teacher makes available to your class. A recording is available only if the lesson is recorded, published and accessible to your account; it is not automatically included with every purchase.' },
      ]),
      section('access-confirmation', 'Find your confirmed lesson', 'For a paid booking, wait for the payment to be verified on Sapiovian. An unpaid reservation, a bank notification or a return from checkout is not the same as a confirmed paid booking.', [
        { title: 'Check the existing order', body: 'Sign in with the account used to book and open My bookings. Check the status, teacher, date, time zone and amount. Keep the order reference.' },
        { title: 'Use your enrolled account', body: 'Open the class from your student workspace when it is available to join. A shared class link does not replace enrollment or grant access to another account.' },
        { title: 'Resolve an unclear payment', body: 'If payment is pending, or your bank shows a charge against an unconfirmed order, check that order and contact the team before paying again.', label: 'Check payment troubleshooting', url: '/help#payment-help' },
      ], 'rich_text'),
      section('joining', 'Be ready at the scheduled time', 'Check your account time zone and the date shown on the booking. Allow time to open the class and check your devices.', [
        { title: 'Prepare your device', body: 'Use a working microphone and, where needed, camera. Allow the requested device permissions and choose the correct input and output devices. Headphones can reduce echo.' },
        { title: 'Follow classroom entry', body: 'The teacher may need to start or unlock the class or admit you from a waiting room. Participation settings can also limit chat, microphones and whiteboard editing.' },
        { title: 'Rejoin the same class', body: 'If you disconnect, return through your dashboard to the same lesson. If access remains blocked, note the message shown and ask for help with that class reference.' },
      ], 'rich_text'),
      section('changes', 'Changes, missed lessons and cancellations', 'Review the cancellation deadline recorded on an individual booking. If a self-service cancellation action is available, read it carefully and confirm the change. A message to support, closing the app or missing the lesson does not itself cancel a booking. If the deadline has passed, or you need a different time, contact the team with the change you need; do not assume the schedule has changed until it is confirmed.', [], 'rich_text'),
      section('after-delivery', 'Return to your work after class', 'Open the completed lesson for resources, assignments and any published recording your account can access. Use “Ask the teacher” for a private question connected to that lesson. State the topic, the step you are unsure about and what you have tried. Recording availability and retention vary; access is not promised indefinitely.', [], 'rich_text'),
      section('delivery-problem', 'Report a lesson that was not delivered as expected', 'If the teacher cancels, the class cannot be accessed or a material lesson problem occurs, send the class or order reference, scheduled time and time zone, what happened and the outcome you need. For a technical issue, include your device, browser and the exact message shown. The team can review the purchase and delivery record; a support request is not confirmation that a refund has completed.', [
        { title: 'Class access and learning issues', body: 'Signed-in students can use Support and select the related class. Keep lesson questions in “Ask the teacher” so they reach the teacher with the right context.', label: 'Open student Support', url: '/student/support' },
        { title: 'Payments and purchase complaints', body: 'Use Contact us for account or payment help. Include the existing order reference and retain the contact reference shown after sending.', label: 'Contact the team', url: '/contact-us#send-message' },
      ]),
      { blockId: 'delivery-next', type: 'cta', title: 'Review the details before you buy', body: 'Compare the lesson offer, check the price and understand the cancellation and refund process before confirming your purchase.', links: [link('Pricing and billing', '/pricing'), link('Cancellations and refunds', '/refund-policy')] },
    ],
  },
  pricing: {
    title: 'Understand the price before you book.',
    summary: 'Lesson prices depend on the teacher and offer. Review the listing and checkout for the amount and currency that apply to your purchase.',
    eyebrow: 'Pricing and billing', pageType: 'page',
    body: 'Each published lesson has its own price. Compare offers for the subject, duration and class format you need, then review the final amount and payment currency at checkout. Check any taxes shown and use the order total when deciding whether to pay.\n\nRead the lesson offer and cancellation terms together. Your purchase details identify the lesson you are paying for; a preferred display currency helps comparison but does not change the payment currency recorded on the order.',
    actions: [link('Compare teacher offers', '/teachers'), link('Open your billing centre', '/account/billing')],
    sections: [
      section('compare-prices', 'Compare like for like', 'A lower displayed price may relate to a different lesson length or class format. Check the full offer before deciding.', [
        { title: 'Lesson and duration', body: 'Read what is included, the intended level and the scheduled length. Check whether you are booking an individual session or enrolling in a class with a shared schedule.' },
        { title: 'Dates and time zone', body: 'Confirm the date and time zone as well as the start time. A convenient price is only useful if you can attend the lesson you are buying.' },
        { title: 'Currency and final total', body: 'Use the display currency to compare where available. Check the currency and total at checkout before authorizing payment. Your bank or card provider may apply its own currency conversion or charges.' },
      ]),
      section('checkout', 'What happens when you pay', 'For a paid booking, Sapiovian creates an order and sends you to Stripe hosted Checkout. Complete the payment there, then review the order status on Sapiovian. A payment can take time to confirm; a return to the website is not itself proof that the booking is paid. If the status is unclear, check the existing order and contact support before paying again.', [], 'rich_text'),
      section('billing-documents', 'Keep purchases and documents together', 'Sign in and open Account → Billing to review the purchases available to your account.', [
        { title: 'Billing details', body: 'Keep the billing name, address and country accurate. Review these details before future purchases; changing a saved profile should not be treated as a correction to a document already issued.' },
        { title: 'Payment history and documents', body: 'Review individual bookings, class payments and promotion purchases in one place. Open available booking invoices, class-payment receipts and promotion documents. A receipt and a tax invoice are different documents.' },
        { title: 'Refund information', body: 'Check available refund actions and the status of any refund associated with a purchase. A request, an approved refund and money received by your bank are different stages.' },
      ]),
      section('refunds', 'Changes, cancellations and refunds', 'Review the applicable refund policy and the details attached to your purchase. Eligibility depends on those terms and the order state. When asking for help, provide the order reference, lesson details and the change you need. Do not include full card numbers or security codes. Refund timing can depend on the payment provider and your bank.', [], 'rich_text'),
      section('currency-records', 'Understand currencies, refunds and billing corrections', 'Purchases and refunds keep their original payment currency. The billing centre shows currency totals separately so a converted display amount is not mistaken for money paid or refunded. Your bank may apply its own conversion or charges.\n\nSave accurate billing details before purchasing. Changing your saved name or address applies to future purchases; it does not rewrite an invoice already issued. Contact the team with the document and order references if a billing document needs review.', [], 'rich_text'),
      { blockId: 'lesson-fulfillment', type: 'cta', title: 'What happens after payment?', body: 'See how confirmation, class entry, lesson resources and delivery problems are handled.', links: [link('Lesson delivery and access', '/lesson-delivery')] },
      { blockId: 'billing-help', type: 'cta', title: 'Need help with an amount or payment?', body: 'Check My bookings and the billing centre first. Include the order reference and the payment status shown when contacting the team.', links: [link('My bookings', '/bookings'), link('Payment troubleshooting', '/help#payment-help'), link('Refund policy', '/refund-policy')] },
    ],
  },
  help: {
    title: 'Find your next step.',
    summary: 'Practical help with your account, booking, classroom and learning resources.',
    eyebrow: 'Help center', pageType: 'page',
    body: 'Choose the topic closest to your problem and follow the checks below. For a question about the lesson itself, open the completed lesson and use “Ask the teacher” so your teacher has context. For account, access or payment problems, contact the Sapiovian team.',
    actions: [link('Read common questions', '/faq'), link('Contact the team', '/contact-us')],
    sections: [
      section('account-help', 'Sign in or recover your account', 'Use the same account you used to book or enroll. A different email address can show a different set of classes.', [
        { title: 'Check your sign-in method', body: 'Choose student or teacher login as appropriate. Use your email and password, or a connected Google or Apple option when it is available on the sign-in page.' },
        { title: 'Reset a forgotten password', body: 'Choose Forgot password and enter your account email. Follow the instructions in the recovery message, check your spam folder and use the most recent link. Never share a recovery link or code with someone else.' },
        { title: 'Ask for account help', body: 'If you still cannot sign in, contact the team with the email address you use and the message you see. Do not send your password. Keep screenshots free of private information.' },
      ], 'rich_text'),
      section('booking-help', 'Find a booking or enrolled class', 'Check the type of purchase and the account you are signed into.', [
        { title: 'Look in the right place', body: 'Open My bookings for an individual lesson order. Open your learning dashboard for enrolled classes and their schedules.' },
        { title: 'Review the current status', body: 'Read the order details and payment state. If you recently paid, allow the status to update and check the existing order before making another payment.' },
        { title: 'Check the scheduled time', body: 'Read the time zone label alongside the class time. Review your account time zone if the schedule appears different from what you expected.' },
      ], 'rich_text'),
      section('payment-help', 'Payment pending, failed or unexpected', 'A checkout return page is not a payment confirmation. Review the order and billing history before retrying.', [
        { title: 'Check the order reference', body: 'Open the existing booking and note the status and amount. If your bank shows a payment but the order is not confirmed, include that information when contacting support.' },
        { title: 'Avoid sharing card details', body: 'Describe the issue using the order reference, payment date, amount and currency. Never send a full card number, card security code, account password or one-time payment code.' },
        { title: 'Use the relevant refund action', body: 'Review the purchase and applicable refund terms. Use an available refund action or contact the team if you need help. A submitted request is not confirmation that a refund has completed.' },
      ], 'rich_text'),
      section('classroom-help', 'Trouble joining, hearing or being heard', 'Start with the account, device and permission checks that affect most classroom access issues.', [
        { title: 'Confirm enrollment and class state', body: 'Join from your dashboard using the enrolled account. Check that you are opening the correct class and that the session is available to join.' },
        { title: 'Allow and select devices', body: 'Allow microphone and camera access in your browser. In device settings, choose the devices you intend to use and check whether another application is using them.' },
        { title: 'Reduce echo and connection pressure', body: 'Use headphones if audio feeds back through your speakers. Stop unnecessary uploads or video calls on the same connection. If you disconnect, rejoin the same class from your dashboard.' },
        { title: 'Check participation permissions', body: 'A muted microphone or view-only board can be part of the teacher’s class settings. Ask the teacher whether student participation is enabled before changing your device setup.' },
      ], 'rich_text'),
      section('after-class-help', 'Find resources or ask a follow-up question', 'The end of the live call does not remove the class context from your learning dashboard.', [
        { title: 'Open completed classes', body: 'Find the class in your learning dashboard and open the lesson recap. Look for the resources and assignments your teacher has shared.' },
        { title: 'Check recording availability', body: 'A recording appears only when the session was recorded, the teacher has published it and your account has access. Ask the teacher if you expected a recording that is not listed.' },
        { title: 'Ask a focused private question', body: 'Open the completed lesson and use “Ask the teacher” to describe the example or step you need help with. Use student Support for an access, recording or other class issue, and select the related class. Explain what you already tried and include enough context for your teacher to respond.' },
      ], 'rich_text'),
      section('settings-help', 'Update account and billing details', 'Open Account → Settings for account details, security and regional preferences. Check your time zone before arranging lessons across regions. Open Account → Billing for billing details, purchase history and available invoices or refund information. Keep your account email current so you can receive important account messages.', [], 'rich_text'),
      { blockId: 'support-details', type: 'cta', title: 'Still need help?', body: 'Include your account email, the class or order reference, what you were trying to do and the exact message shown. For a device issue, include the browser and device you used. Remove private information from screenshots. Keep the contact reference after sending your message.', links: [link('Send a support message', '/contact-us'), link('Recover your password', '/forgot-password')] },
    ],
  },
  faq: {
    title: 'Questions before and after your first lesson.',
    summary: 'Answers about choosing a teacher, bookings, the live classroom and teaching on Sapiovian.',
    eyebrow: 'Frequently asked questions', pageType: 'faq',
    body: 'Browse by topic or search for a word such as payment, recording or password. For step-by-step troubleshooting, visit the help center.',
    actions: [link('Open the help center', '/help'), link('Find a teacher', '/teachers')],
    sections: [
      section('finding-lessons', 'Finding a teacher and getting started', '', [
        question('Can I browse before creating an account?', 'Yes. Public teacher profiles are available to browse. Sign in as a student when you are ready to book or enroll so the class and purchase can be linked to your account.'),
        question('How do I choose a suitable teacher?', 'Start with the subject and your current level. Compare the teacher’s background, teaching language, lesson descriptions and any published demo. Check the format, duration, schedule and price before deciding.'),
        question('Which subjects and languages are available?', 'Availability depends on the teachers and lessons currently published. Search the directory for the topic you need and check the teaching language on the profile or class details.'),
        question('Are lessons individual or in a group?', 'The platform supports individual bookings and enrolled classes with a shared schedule. Read the offer details to understand which format you are choosing.'),
        question('Is a particular learning result guaranteed?', 'A lesson listing describes the offer; it does not guarantee a grade, qualification or learning outcome. Discuss your goal and starting level with the teacher, and plan time for practice between lessons.'),
        question('How do time zones work?', 'Check the time zone label next to a lesson or calendar entry. Keep your account time zone accurate, especially when your teacher is in another region or clocks change locally.'),
      ], 'faq_list'),
      section('booking-payments', 'Bookings, prices and payments', '', [
        question('How much does a lesson cost?', 'Prices vary by teacher, lesson duration and class format. Read the published offer and check the final amount and currency at checkout. The pricing guide explains how to compare offers.'),
        question('Does changing the display currency change my payment currency?', 'A display currency helps you compare prices. Check the currency on the order and at checkout to see what you will actually pay. Your bank may apply separate conversion or other charges.'),
        question('How do I pay for a booking?', 'Paid bookings use Stripe hosted Checkout. Review the order, complete the payment there and return to Sapiovian to check the payment and booking status.'),
        question('I returned from checkout. Is my booking confirmed?', 'Check the order status in My bookings. Returning from checkout alone is not payment confirmation. If the payment is pending or unclear, check the existing order before paying again.'),
        question('Where can I find invoices and payment history?', 'Sign in and open Account → Billing. The billing centre brings together supported purchase history, billing details and available documents, including booking and promotion purchases.'),
        question('Can I cancel or request a refund?', 'Review the applicable refund policy and the terms attached to your purchase. Eligibility depends on those terms and the order state. Use an available refund action or contact the team with your order reference.'),
      ], 'faq_list'),
      section('lesson-access', 'During and after the lesson', '', [
        question('What equipment do I need?', 'Use a computer with a current supported browser, a reliable internet connection, a microphone and speakers or headphones. Check your camera and audio and allow the required browser permissions before joining.'),
        question('Can I use the whiteboard during class?', 'Students can contribute when the teacher enables the relevant permissions. The teacher may keep the board view-only while explaining and open it for exercises or discussion.'),
        question('What can the whiteboard do?', 'It supports freehand work, text, shapes and connected diagrams, equations, graphs, tables, teaching material and multiple pages. The tools available to a student depend on classroom permissions.'),
        question('Are all classes recorded?', 'No. A recording is available only when the class was recorded, the teacher has published it and your account has access. Do not assume every lesson will include a recording.'),
        question('Where are my materials and assignments?', 'Open the class from your learning dashboard. Completed classes include a lesson recap with the resources and work your teacher has made available.'),
        question('Can I ask a question after the session ends?', 'Yes. Open the completed lesson and use “Ask the teacher” to send a private question linked to that class. Mention the example or step you are stuck on and what you have already tried. You can return to the thread for replies.'),
        question('What should I do if I lose my connection?', 'Rejoin the same class from your dashboard using the enrolled account. Check your internet connection and browser permissions. If you still cannot enter, use the classroom troubleshooting guide or contact the team.'),
      ], 'faq_list'),
      section('accounts-teaching', 'Accounts, teaching and support', '', [
        question('How do I reset my password?', 'Select Forgot password on the sign-in page and enter your account email. Follow the latest recovery message and check your spam folder. Contact the team if you still cannot access your account.'),
        question('Can I sign in with Google or Apple?', 'Use the Google or Apple option when it is available on your sign-in page. Keep using the account associated with your bookings and check account settings for connected sign-in methods.'),
        question('How can I become a teacher?', 'Contact our team about teacher access, profile review and the terms for teaching. If you already have a teacher account, use teacher login to prepare your profile and lessons.'),
        question('Where do teachers see earnings and payouts?', 'Teachers can review eligible earnings and payout information in the earnings workspace. A student payment, a refund and a completed teacher payout have different states; check the relevant record for its current status.'),
        question('Who should I contact for help?', 'For a lesson question, use “Ask the teacher” in the completed lesson. For a class access or recording issue, use student Support and select the related class. For account, payment or platform access problems, use Contact us. Include the class or order reference and never send passwords or full card details.'),
      ], 'faq_list'),
      { blockId: 'learning-resources', type: 'faq_list', title: 'Preparing, practicing and teaching', items: [
        { title: 'What should I bring to my first lesson?', body: 'Bring one attempted example, the topic or level you are working on and the point where you become unsure. Check the booking time zone and your devices, then use the lesson to agree a suitable next task.', label: 'Prepare for your first lesson', url: '/resources/prepare-for-your-first-lesson' },
        { title: 'How can I compare teachers beyond the price?', body: 'Compare the teaching language, level, relevant experience, published lesson approach and practical details. A useful match should fit your goal and schedule as well as your budget.', label: 'Choose an online teacher', url: '/resources/choose-an-online-teacher' },
        { title: 'How should I practice between lessons?', body: 'Recap the main idea, try a related task independently and review the result. Keep the attempted step and a focused question for your teacher. Adjust the task size to the time you can maintain.', label: 'Build a study routine', url: '/resources/study-between-lessons' },
        { title: 'How can the board help me understand mathematics?', body: 'A teacher can place a diagram next to the equation it represents, build a solution in stages and review your own attempt when editing is enabled. Our mathematics guide works through equivalent fractions and addition.', label: 'Explore a mathematics example', url: '/resources/learning-mathematics-online' },
        { title: 'What can I prepare for a language conversation lesson?', body: 'Choose a situation such as introducing yourself, requesting information or explaining an opinion. Prepare a few useful expressions and a phrase for asking for clarification, then adapt the task with your teacher.', label: 'Plan purposeful language practice', url: '/resources/language-conversation-practice' },
        { title: 'What makes a coding question useful for a lesson?', body: 'Show a small example, the expected result, the actual result and the relevant error text. Use your own coding environment to run the example and the shared board to discuss the logic. Remove credentials or private data before sharing.', label: 'Prepare an online coding lesson', url: '/resources/learning-coding-online' },
        { title: 'Where can I start with exam revision?', body: 'Use the current syllabus and assessment guidance, try a small selection of suitable tasks and identify the kind of difficulty your attempts reveal. Choose a realistic priority and leave time to review the work.', label: 'Build an exam revision plan', url: '/resources/plan-your-exam-revision' },
        { title: 'Do you have guidance for planning an online class?', body: 'Yes. Teacher resources cover the learning goal, worked example, student attempt and follow-up, as well as profile writing and shared whiteboard teaching patterns.', label: 'Read the online class planning guide', url: '/resources/plan-your-first-online-class' },
      ] },
    ],
  },
  'contact-us': {
    title: 'Tell us what you need help with.',
    summary: 'Contact the Sapiovian team about your account, a payment, teacher access or a platform question.',
    eyebrow: 'Contact us', pageType: 'page',
    body: 'Choose the category that fits your message and use an email address where you can receive a reply. If you are contacting us about an existing account, use the email associated with it. After sending, keep the reference shown on this page.',
    actions: [link('Send a message', '/contact-us#send-message'), link('Check the help center', '/help')],
    sections: [
      section('before-contacting', 'Get your question to the right place', 'A few details help the team understand what happened without asking you to repeat the basics.', [
        { title: 'A question about your lesson', body: 'Open the completed lesson and use “Ask the teacher” to ask a private question. Include the topic, example and the step you need help with.', label: 'Find your completed lesson', url: '/student/classes/completed' },
        { title: 'Account, access or payment help', body: 'Include the account email, class or order reference and the message you see. For a device issue, tell us which device and browser you used.', label: 'Check the help center', url: '/help' },
        { title: 'Interested in teaching?', body: 'Tell us your subjects, teaching languages and experience. Ask about teacher account access and the requirements and terms that apply.', label: 'Read the teacher guide', url: '/for-teachers' },
      ]),
      section('purchase-help', 'Help with a payment or lesson delivery', 'Choose “Account or payment support”. Include the order or class reference, payment amount and currency, scheduled lesson time and what happened. Say whether you need access help, a correction, cancellation or a refund review. Do not make another payment to resolve an unclear status, and do not send card details or payment codes.', [
        { title: 'Check your existing order', body: 'Review the status before contacting the team, and include the message shown if confirmation or access is unclear.', label: 'Open My bookings', url: '/bookings' },
        { title: 'Understand the next step', body: 'Read how lessons are delivered and how cancellation and refund requests are handled.', label: 'Review lesson delivery', url: '/lesson-delivery' },
      ]),
      section('complaints', 'Make a complaint or request a further review', 'Choose “Account or payment support” and start your subject with “Complaint”. Explain what happened, the relevant dates and references, any action already taken and the outcome you are seeking. Keep your message factual and include only the information needed to understand the issue.\n\nKeep the contact reference shown after sending and any reply you receive. If the response does not address your concern, send a follow-up through this form with the original reference and explain what still needs review. Sending a complaint does not itself change the booking, payment or refund status. Your applicable consumer and payment-provider rights remain separate from this contact process.', [], 'rich_text'),
      section('privacy-requests', 'Ask about your personal information', 'Choose “General question” and start your subject with “Privacy request”. Tell us whether you want to review, correct or request a copy or deletion of information, and identify the account or class involved. Use the email associated with the account where possible. The team may need to verify that the request relates to your account before disclosing or changing information.\n\nDo not send a password, recovery link, full card details or identity documents through this form. If more information is needed, ask the team how it should be provided. Requests may be subject to the rights and exceptions that apply to your situation.', [], 'rich_text'),
      section('after-contacting', 'After you send your message', 'A successful submission shows a contact reference. Keep it for any follow-up. If the page reports that sending failed, the message has not been confirmed as received; check the details and try again. Watch the email address you supplied for a reply. A submission acknowledgement confirms receipt, not a completed cancellation, refund, account change or resolution.', [], 'rich_text'),
    ],
  },
  ...PUBLIC_POLICIES,
  ...RESOURCE_CONTENT,
  'teacher-marketplace': {
    title: 'Find a teacher for your next learning step.',
    summary: 'Compare published teacher profiles, lesson options and available schedules.',
    pageType: 'landing', eyebrow: 'Teacher directory', body: 'Start with your subject and learning goal. Read the teaching background and language, review the lesson format and duration, then check the schedule and final price before booking.', sections: [],
    actions: [link('Browse teacher profiles', '/teachers'), link('How booking works', '/how-it-works')],
  },
};
