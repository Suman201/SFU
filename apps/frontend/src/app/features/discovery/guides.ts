import type { TeacherGuide } from '@native-sfu/contracts';
import type { ResourceSlug } from '../content/resource-index';
import { guideLabel, guidePath } from '../content/public-urls';

interface LessonGuide {
  focus: string;
  intro: string;
  example: string;
  preparation: string;
  resource: ResourceSlug;
  city?: string;
  zone?: string;
}

// Write a real starting point for each lesson. Never infer curricula, residence
// or qualifications from a teacher's market preferences.
const guides: Record<TeacherGuide, LessonGuide> = {
  mathematics: {
    focus: 'Fractions, algebra and geometry',
    intro: 'Find a mathematics teacher who can work through a problem with you and help you explain why each step works.',
    example: 'Why is ½ + ¼ equal to ¾?',
    preparation: 'Draw two equal strips. Shade half of one and a quarter of the other. Divide both into quarters, then count the shaded pieces. Try the same method with thirds and sixths.',
    resource: 'learning-mathematics-online'
  },
  english: {
    focus: 'Speaking, listening and writing',
    intro: 'Choose an English teacher for a real conversation you want to have, from joining a meeting to telling a story clearly.',
    example: 'How would you ask for a deadline extension?',
    preparation: 'Write the request as a message to a friend. Then adapt it for a colleague. Ask which words make the second request sound polite while keeping the new date clear.',
    resource: 'language-conversation-practice'
  },
  coding: {
    focus: 'Programming, logic and debugging',
    intro: 'Compare coding teachers who can help you trace a program, test an idea and understand the cause of an error.',
    example: 'Why does a loop miss the last item?',
    preparation: 'Use a list with three items. Write down the index on each pass and compare it with the stopping condition. Test the change on a list with just one item.',
    resource: 'learning-coding-online'
  },
  python: {
    focus: 'Functions, data and Python projects',
    intro: 'Work with a Python teacher on a small program you can run yourself. Bring a sample input and the result you expected.',
    example: 'Why does my function print 6 but return None?',
    preparation: 'Try assigning the result to a variable. Compare a function that prints the answer with one that returns it, then use the returned number in a second calculation.',
    resource: 'learning-coding-online'
  },
  physics: {
    focus: 'Forces, motion and energy',
    intro: 'Find a physics teacher to connect diagrams, equations and units. Start with a prediction before doing the calculation.',
    example: 'What does a flat line mean on a motion graph?',
    preparation: 'Label one vertical axis distance and the other speed. Draw a horizontal line above zero on each. Describe the motion in words and explain why the two answers differ.',
    resource: 'plan-your-exam-revision'
  },
  chemistry: {
    focus: 'Reactions, equations and bonding',
    intro: 'Compare chemistry teachers who can help you connect particle diagrams with chemical equations and calculations.',
    example: 'How do you balance H₂ + O₂ → H₂O?',
    preparation: 'Count hydrogen and oxygen atoms on both sides. Use two water molecules and two hydrogen molecules. Check why changing a coefficient keeps the substance the same.',
    resource: 'study-between-lessons'
  },
  biology: {
    focus: 'Cells, genetics and ecosystems',
    intro: 'Choose a biology teacher to practise reading diagrams, linking processes and explaining a result in your own words.',
    example: 'How does water move through a plant?',
    preparation: 'Sketch the path from root hairs to leaves. Label the xylem and mark where water leaves the plant. Ask how the rate might change on a windy day.',
    resource: 'plan-your-exam-revision'
  },
  french: {
    focus: 'Conversation, grammar and pronunciation',
    intro: 'Practise French with a teacher who can listen to your phrasing and help you respond when a conversation changes direction.',
    example: 'Could you change a train ticket in French?',
    preparation: 'Prepare the destination, date and time you need. Role-play a sold-out train and ask for a different departure. Repeat the conversation without reading your notes.',
    resource: 'language-conversation-practice'
  },
  'united-kingdom': {
    city: 'London', zone: 'Europe/London', focus: 'UK schoolwork and exam practice',
    intro: 'Compare online teachers who work with learners in the United Kingdom. Check lesson times in London time and ask about your course or exam board.',
    example: 'Could we review a GCSE question together?',
    preparation: 'Share the subject, exam board and tier where relevant. Bring your first attempt and the mark scheme. Ask the teacher to identify where your reasoning needs more detail.',
    resource: 'plan-your-exam-revision'
  },
  germany: {
    city: 'Berlin', zone: 'Europe/Berlin', focus: 'Coursework and bilingual study',
    intro: 'Find online teachers for learners in Germany. Compare times in Berlin and check which languages each teacher uses to explain new material.',
    example: 'Can we work from my Abitur practice paper?',
    preparation: 'Mention your federal state and course level. Choose a task you found difficult and keep its original wording. Agree on the language for explanations and for your final answer.',
    resource: 'prepare-for-your-first-lesson'
  },
  france: {
    city: 'Paris', zone: 'Europe/Paris', focus: 'Written work and oral presentations',
    intro: 'Explore online teachers for learners in France. Compare lesson options in Paris time and plan a practice session for a presentation or written assignment.',
    example: 'Can we rehearse a Grand oral question?',
    preparation: 'Bring a question from your specialism and a short outline. Deliver the opening without notes, take a follow-up question and revise the point that was hardest to explain.',
    resource: 'language-conversation-practice'
  },
  spain: {
    city: 'Madrid', zone: 'Europe/Madrid', focus: 'Revision and timed answers',
    intro: 'Compare teachers who teach learners in Spain. Times on this page follow Madrid. Check your device’s local time on the teacher profile before booking.',
    example: 'How should I practise a Bachillerato topic?',
    preparation: 'Pick a question from your course and share the region and language you study in. Try a timed answer, then ask which parts need an example or a clearer explanation.',
    resource: 'plan-your-exam-revision'
  },
  italy: {
    city: 'Rome', zone: 'Europe/Rome', focus: 'Oral exams and linking subjects',
    intro: 'Find teachers for learners in Italy and compare lesson times in Rome. Choose a teacher who can help you practise explaining connections across topics.',
    example: 'Could we practise a maturità discussion?',
    preparation: 'Choose one source, such as a short text or chart. Explain what it shows, connect it to another subject and ask the teacher to challenge the link you made.',
    resource: 'study-between-lessons'
  },
  ireland: {
    city: 'Dublin', zone: 'Europe/Dublin', focus: 'Leaving Certificate preparation',
    intro: 'Explore teachers for learners in Ireland. Compare times in Dublin and look for experience with the subject and level you are studying.',
    example: 'Can we plan a Leaving Certificate answer?',
    preparation: 'Share your subject, level and the question you want to attempt. Outline an answer under time pressure, then compare it with the marking criteria and choose one revision task.',
    resource: 'plan-your-exam-revision'
  }
};

export function guideDetails(key: TeacherGuide) {
  const guide = guides[key];
  const name = guideLabel(key);
  const subject = ['english', 'french', 'python'].includes(key) ? name : key;
  const title = guide.city ? 'Online teachers for learners in ' + (key === 'united-kingdom' ? 'the ' : '') + name :
    'Online ' + subject + ' teachers';
  return { ...guide, key, name, title, path: guidePath(key) };
}
