/** Small discovery index shared with the homepage; article bodies stay in the lazy public-page bundle. */
export const RESOURCE_INDEX = [
  { slug: 'choose-an-online-teacher', title: 'How to choose an online teacher', summary: 'Compare profiles and lesson offers using your goal, starting level, language, schedule and budget.', audience: 'Students', category: 'Getting started' },
  { slug: 'prepare-for-your-first-lesson', title: 'Prepare for your first online lesson', summary: 'A practical checklist for devices, materials and the questions that give your teacher a useful starting point.', audience: 'Students', category: 'Getting started' },
  { slug: 'study-between-lessons', title: 'Turn a lesson into a study routine', summary: 'Build a manageable practice loop, keep an error log and ask a focused follow-up question.', audience: 'Students', category: 'Study skills' },
  { slug: 'learning-mathematics-online', title: 'Learn mathematics step by step', summary: 'Use diagrams, worked examples and independent practice to make your mathematical reasoning visible.', audience: 'Students', category: 'Subject guides' },
  { slug: 'language-conversation-practice', title: 'Make language practice more purposeful', summary: 'Plan speaking tasks, use feedback and build a small set of expressions you can use in a real conversation.', audience: 'Students', category: 'Subject guides' },
  { slug: 'learning-coding-online', title: 'Get more from an online coding lesson', summary: 'Bring a small reproducible problem, trace the logic and test a solution you can explain.', audience: 'Students', category: 'Subject guides' },
  { slug: 'plan-your-exam-revision', title: 'Build an exam revision plan', summary: 'Map the syllabus, choose the next topic and review practice attempts without guessing what to study next.', audience: 'Students', category: 'Study skills' },
  { slug: 'teacher-profile-guide', title: 'Write a teaching profile learners can assess', summary: 'Explain who you teach, what a lesson covers and the experience that supports your offer.', audience: 'Teachers', category: 'Teaching resources' },
  { slug: 'plan-your-first-online-class', title: 'Plan an online class from goal to follow-up', summary: 'A reusable lesson structure with examples, participation choices and a clear next task.', audience: 'Teachers', category: 'Teaching resources' },
  { slug: 'teach-with-a-shared-whiteboard', title: 'Teach clearly with a shared whiteboard', summary: 'Organize pages, build explanations in stages and use diagrams and student practice with a purpose.', audience: 'Teachers', category: 'Teaching resources' },
] as const;

export type ResourceSlug = (typeof RESOURCE_INDEX)[number]['slug'];
export const resourceUrl = (slug: ResourceSlug): string => `/resources/${slug}`;
