import type { CmsPageBlock } from '@native-sfu/contracts';
import type { PublicContentPage } from './public-content';
import { RESOURCE_INDEX, resourceUrl, type ResourceSlug } from './resource-index';

const prose = (blockId: string, title: string, body: string): CmsPageBlock => ({ blockId, type: 'rich_text', title, body });
const steps = (blockId: string, title: string, body: string, items: NonNullable<CmsPageBlock['items']>): CmsPageBlock => ({ blockId, type: 'rich_text', title, body, items });
const cards = (blockId: string, title: string, body: string, items: NonNullable<CmsPageBlock['items']>): CmsPageBlock => ({ blockId, type: 'feature_grid', title, body, items });
const related = (...slugs: ResourceSlug[]): CmsPageBlock => ({ blockId: 'related-guides', type: 'feature_grid', title: 'Continue with a related guide', items: slugs.map(slug => {
  const item = RESOURCE_INDEX.find(entry => entry.slug === slug)!;
  return { title: item.title, body: item.summary, label: item.title, url: resourceUrl(slug) };
}) });

const ARTICLES: Record<ResourceSlug, Pick<PublicContentPage, 'body' | 'sections'>> = {
  'choose-an-online-teacher': {
    body: 'A useful teacher search starts with a clear description of what you need help with. “Mathematics” identifies a subject; “I can solve equations in class but get stuck when the question is written as a word problem” gives a much more useful starting point. You can refine that description as you learn.\n\nUse this guide to compare the information teachers publish and prepare questions for your first lesson. Available subjects, formats and schedules depend on the current teacher listings. Compare the details that matter to your own learning goal.',
    sections: [
      steps('define-your-goal', 'Write a short learning brief', 'Keep a few lines of notes you can bring to the lesson. You do not need to turn this into a formal study plan.', [
        { title: 'Describe the task', body: 'Name the topic or skill and one thing you want to be able to do. For example: explain how to add fractions with different denominators, take part in a short conversation, or debug a loop that produces the wrong result.' },
        { title: 'Show your starting point', body: 'Choose an example you attempted. Mark the last step you understand and the first step that becomes unclear. If you have a syllabus or assignment, note the relevant topic and level.' },
        { title: 'State the practical limits', body: 'Write down the teaching language you need, the times you can attend and a budget you can maintain. Include any upcoming assessment date without assuming a particular result can be guaranteed.' },
      ]),
      cards('compare-profiles', 'Compare the evidence in a profile', 'Look for details that help you decide whether the teacher’s offer fits your brief.', [
        { title: 'Relevant teaching focus', body: 'Check whether the introduction describes your level and topic. Experience teaching an advanced subject does not by itself tell you how a teacher approaches introductory explanations.' },
        { title: 'An understandable lesson offer', body: 'Read the intended learner, lesson purpose, format and duration. Check any prerequisites. A vague description is a reason to seek clarification before purchasing.' },
        { title: 'Examples and communication', body: 'Where a demo or introduction is published, consider whether you can follow the explanation and language. A polished presentation can be helpful, but your ability to understand the teaching matters too.' },
      ]),
      prose('compare-offers', 'Check the offer as carefully as the profile', 'Compare the same kind of lesson: an individual session and an enrolled group class can have different schedules and participation expectations. Check the date, time zone, duration, final payable amount and cancellation details. A preferred display currency is useful for comparison; read the payment currency at checkout. If information needed for your decision is missing, contact the team before paying.'),
      prose('first-lesson-fit', 'Use the first lesson to assess the working relationship', 'Bring your learning brief and example. Notice whether you can explain where you are stuck, ask for clarification and understand the next task. At the end, try to describe one idea in your own words. Discuss what to practice next and how to raise a follow-up question. A useful review is specific: “I can now set up the equation, but I still need help checking my answer.”'),
      prose('review-the-fit', 'Review the fit over time', 'Keep a short record of what you work on and what you can do independently. If the level or pace is unsuitable, explain the difficulty clearly rather than relying only on a general feeling that a lesson was easy or hard. Review future bookings and the relevant terms before changing your schedule. A teacher’s profile and a lesson plan do not promise a particular grade or result.'),
      related('prepare-for-your-first-lesson', 'study-between-lessons'),
    ],
  },
  'prepare-for-your-first-lesson': {
    body: 'A first online lesson is easier to begin when the practical details are settled and you have one example ready to discuss. Preparation does not mean learning the topic in advance. Its purpose is to help the teacher see your starting point and to keep device checks from taking over your learning time.\n\nUse the checklist below for an individual lesson or an enrolled class, adapting it to the instructions on the actual booking. A class may have its own preparation requirements, so read those first.',
    sections: [
      steps('before-the-day', 'Before the lesson day', 'Check the details that would prevent you from attending the correct lesson.', [
        { title: 'Confirm the booking and account', body: 'Check the current order or enrollment status. Use the account associated with the purchase. Keep the class or booking reference available if you need help with access.' },
        { title: 'Read the time zone and format', body: 'Check the date, start time, time zone and duration. Note whether the lesson is individual or part of a class schedule, and read any preparation instructions.' },
        { title: 'Choose one useful example', body: 'Prepare an attempted problem, a short piece of writing, an error message or a speaking task. Include your own attempt so the teacher can see how you approached it.' },
      ]),
      cards('device-check', 'Set up your learning space', 'Use a computer with a current supported browser and a connection suitable for a live call.', [
        { title: 'Sound and camera', body: 'Check the microphone, speakers and camera you intend to use. Allow browser permissions and select the correct devices. Headphones can help if speaker sound is feeding back into your microphone.' },
        { title: 'Material within reach', body: 'Open the relevant notes or files and keep a notebook available if you use one. Close unrelated calls or applications using your camera and microphone.' },
        { title: 'A clear starting point', body: 'Write down your goal and the question you most want to ask. A short list is enough; you do not need a finished presentation or a long explanation of every difficulty.' },
      ]),
      prose('opening-conversation', 'What to tell the teacher at the start', 'Try a simple introduction: “I am working on ___. I can do ___ on my own, but I get stuck when ___. Here is an example I tried.” If you are preparing for an assessment, identify the syllabus or topic and the date. Explain any unfamiliar vocabulary or pace issue early so the teacher can respond to it.'),
      prose('during-class', 'How to participate when something is unclear', 'Ask about the exact step where you lost track. You might say, “Why did the denominator change here?” or “Can we try a second example before moving on?” Use class chat when it is available or speak when the teacher allows it. Whiteboard editing and other participation tools depend on the teacher’s settings; a view-only tool may be intentional.'),
      prose('before-leaving', 'Leave with a next step', 'Before the lesson ends, recap the main idea and check the task to practice. Note where to find the material and whether a recording will be published; not every lesson is recorded. Later, open the completed lesson for available resources and use “Ask the teacher” for a private learning question. Use student Support for a class access or recording problem.'),
      related('choose-an-online-teacher', 'study-between-lessons'),
    ],
  },
  'study-between-lessons': {
    body: 'A lesson can explain a method, but the next useful question often appears when you try it yourself. A manageable study routine gives you a way to notice that difficulty and bring it back to the teacher with context. The routine should fit the time you actually have.\n\nUse the example below as a starting point. Adapt the task size and schedule with your teacher, especially when a course or assignment already has specific instructions.',
    sections: [
      steps('practice-loop', 'Use a small practice loop', 'Choose a task you can complete and review rather than collecting a large list you cannot realistically start.', [
        { title: 'Recall the main idea', body: 'Without copying your notes, write a short explanation of the method or say it aloud. Then compare it with the lesson material and mark what you left out or misunderstood.' },
        { title: 'Try one similar task', body: 'Use a fresh example at a comparable level. Work through it independently and keep the working, including steps you crossed out. For a speaking skill, try the task with a slightly different situation.' },
        { title: 'Check the result and reasoning', body: 'Use the answer or feedback your teacher provided where available. Record whether the difficulty was understanding the instruction, choosing a method, carrying it out or checking the result.' },
        { title: 'Choose the next action', body: 'Repeat a small part, attempt a related task or ask a question. Avoid replacing the whole study plan every time one example goes wrong; identify the specific step that needs attention.' },
      ]),
      cards('error-log', 'Keep an error log that is useful to read', 'A few clear entries are more helpful than a long document with no explanation.', [
        { title: 'The task', body: 'Record the topic and enough of the example to recognize it. For example, “Adding 2/3 and 1/6” is more useful than “fractions again”.' },
        { title: 'The attempted step', body: 'Write what you did and why. Keep the original attempt so the teacher can distinguish a misunderstanding from a small calculation or transcription error.' },
        { title: 'The question', body: 'Ask what you need to understand next. “Why do we make sixths before adding?” gives a teacher a clearer starting point than “I do not get any of this”.' },
      ]),
      prose('weekly-example', 'An example of a manageable week', 'After the lesson, make a short recap and choose a small practice task. On another day, attempt it without looking at the worked example. Before your next class, review the result and select the question that still matters. If your available time changes, reduce the size of the task instead of assuming every week must follow the same timetable.'),
      prose('follow-up-message', 'Write a focused follow-up question', 'Open the completed lesson and use “Ask the teacher”. A useful message includes the topic, your attempt and the point of uncertainty: “In our fraction example, I changed 2/3 to 2/6. My answer was different from the example. Why does the numerator need to change too?” Return to the private thread for replies and add clarification if needed. The feature provides a question channel, not a guaranteed response time.'),
      prose('review-progress', 'Review what you can do independently', 'Keep examples from different points in your study routine. Ask whether you can explain the method, use it on a new task and check the answer. Completion of a page or recording is useful activity, but it does not by itself show which skills you can use. Share specific difficulties with the teacher so the next lesson has a clear purpose.'),
      related('learning-mathematics-online', 'language-conversation-practice', 'plan-your-exam-revision'),
    ],
  },
  'learning-mathematics-online': {
    body: 'An online mathematics lesson can make the steps of a solution visible. A teacher can combine handwriting, diagrams, equations, graphs and tables, then ask you to attempt a related problem. Your own working helps the teacher see where an explanation should begin.\n\nThe example here uses fractions to show that process. Use it to prepare questions about your own working, and check published teacher profiles for the topic and level you need.',
    sections: [
      cards('math-goals', 'Choose a mathematical goal you can demonstrate', 'A specific task helps you and the teacher assess the explanation.', [
        { title: 'Understand a representation', body: 'Examples include connecting a fraction to a diagram, explaining the gradient of a line or reading values from a table. Ask what each part of the representation means.' },
        { title: 'Explain a method', body: 'Choose one procedure and try to justify the steps. For example, explain why adding the same amount to both sides of an equation preserves equality.' },
        { title: 'Apply and check', body: 'Try a new problem, show the working and use a suitable check. A correct answer is easier to assess when you can explain how you reached it.' },
      ]),
      steps('worked-fractions', 'Worked example: 1/2 + 1/4', 'Imagine the same whole divided in two different ways. The diagram and calculation should describe the same quantities.', [
        { title: 'Express both fractions in quarters', body: 'One half is the same amount as two quarters: 1/2 = 2/4. Both the numerator and denominator are multiplied by 2, so the value of the fraction stays the same.' },
        { title: 'Combine equal-sized parts', body: 'Add the two quarters and one quarter: 2/4 + 1/4 = 3/4. The result is three quarters because all the parts now have the same size.' },
        { title: 'Check the size of the answer', body: 'Three quarters is greater than one half and less than one whole. That agrees with adding a positive quarter to a half.' },
        { title: 'Try a related example', body: 'For 2/3 + 1/6, express the thirds as sixths: 2/3 = 4/6. Then 4/6 + 1/6 = 5/6. Explain why changing 2/3 to 2/6 would change its value.' },
      ]),
      prose('using-the-board', 'Use the board to connect the explanation', 'A teacher can draw equal-sized bars for the same whole, label the fractions and place the equation alongside the diagram. Separate pages can hold the worked example and your attempt. When student editing is enabled, show your own partitioning or calculation. Ask the teacher to check the meaning of a step before adding more symbols to the page.'),
      prose('independent-practice', 'Practice with a task you can explain', 'Try 3/4 + 1/8 using eighths. You should reach 6/8 + 1/8 = 7/8. Explain why the denominator remains 8 after adding. If the calculation is easy, ask your teacher for a suitable next task rather than assuming a harder-looking expression is always the right progression.'),
      prose('math-preparation', 'What to bring to a mathematics lesson', 'Have an attempted example, the relevant topic or syllabus and any instructions about how your work must be shown. Include the step where you became unsure. After class, keep a short error log and revisit the example independently. Use the completed lesson’s private question area when a particular explanation needs clarification.'),
      related('study-between-lessons', 'plan-your-exam-revision'),
    ],
  },
  'language-conversation-practice': {
    body: 'Language practice is easier to plan when the speaking task has a purpose. Instead of preparing a long list of unrelated words, choose a situation you want to handle and the expressions you might need. The language, level and lesson approach depend on the teacher’s offer.\n\nThese examples are adaptable speaking activities. Ask the teacher to help you choose a task that matches your current level and the situations where you want to use the language.',
    sections: [
      cards('conversation-goals', 'Start with a situation', 'Choose a small task that has a clear beginning and end.', [
        { title: 'Introduce yourself', body: 'Describe your interests, current work or study and one reason you are learning the language. Prepare enough detail for a follow-up question rather than memorizing a single sentence.' },
        { title: 'Ask for information', body: 'Practice asking about a place, event or service. Include a clarification question, such as asking someone to repeat a time or explain an unfamiliar word.' },
        { title: 'Explain an opinion', body: 'Choose a familiar topic, state your view and give a reason. At a suitable level, add an example or explain how your view differs in another situation.' },
      ]),
      steps('practice-cycle', 'An example conversation practice cycle', 'Adapt the task and correction style with the teacher.', [
        { title: 'Prepare a small phrase set', body: 'Choose a greeting, an opening question and a few expressions that support the task. Add a phrase for requesting clarification so you can keep participating when you do not understand.' },
        { title: 'Attempt the conversation', body: 'Try the task with the teacher without reading every sentence from notes. Keep the goal in mind, such as explaining a preference or obtaining the information you need.' },
        { title: 'Review selected feedback', body: 'Ask which one or two changes would make this attempt clearer. That might concern word choice, sentence structure or pronunciation. Check the meaning of a correction before writing it into your notes.' },
        { title: 'Try a variation', body: 'Change a detail, such as the location, reason or question. Reuse the useful expressions while adapting them to the new situation, then note where you still need help.' },
      ]),
      prose('sample-prompts', 'Prompts you can bring to a lesson', 'Try “Tell me about a place you would recommend and why”, “Ask for the information you need to plan a visit” or “Describe a problem and request a possible solution”. Start with familiar vocabulary and adjust the task with your teacher. If you need work-related practice, use a fictional scenario and keep confidential workplace information out of the example.'),
      prose('board-and-chat', 'Use the classroom to keep useful language visible', 'The shared whiteboard can hold a short dialogue, a small phrase bank or a diagram of the situation. Class chat can help capture a spelling or correction when enabled. Keep notes selective so you can still focus on listening and responding. Ask permission before recording another person or distributing class material; platform recording availability depends on the class.'),
      prose('after-language-class', 'Turn corrections into a small practice task', 'Write a few sentences or prepare a short spoken response using the expressions you worked on. Compare your attempt with the feedback you received. Bring one question to the next lesson, or use “Ask the teacher” in the completed lesson to clarify a specific correction. A realistic task you can repeat is easier to review than a large vocabulary list with no context.'),
      related('prepare-for-your-first-lesson', 'study-between-lessons'),
    ],
  },
  'learning-coding-online': {
    body: 'A coding lesson is more useful when you can show what the program should do, what it actually does and the smallest example that demonstrates the difference. This gives the teacher a concrete problem to reason about with you.\n\nSapiovian’s classroom provides communication and a shared board for tracing logic and explaining ideas. Use your own development environment for running code. Check the teacher’s profile for the programming language, level and type of lesson offered.',
    sections: [
      steps('prepare-a-problem', 'Prepare a reproducible example', 'Keep the example focused on the behavior you want to understand.', [
        { title: 'State the expected behavior', body: 'Describe a specific input and the output you expected. For a function that totals a list, an input of 2, 4 and 6 should produce 12.' },
        { title: 'Record the actual result', body: 'Copy the relevant error message or describe the incorrect output. Note the programming language and the environment details needed to understand the example.' },
        { title: 'Reduce the example', body: 'Remove unrelated parts while keeping the behavior you need to discuss. Share only material you are allowed to use, and remove passwords, access tokens and private data from code or screenshots.' },
      ]),
      steps('trace-the-logic', 'Worked example: trace a running total', 'A short trace can reveal the difference between the intended algorithm and its implementation.', [
        { title: 'Define the starting state', body: 'The running total begins at 0. The values to visit are 2, 4 and 6. Write the current value and total in separate columns on the board.' },
        { title: 'Follow one step at a time', body: 'After adding 2, the total is 2. After adding 4, it is 6. After adding 6, it is 12. Check that each value was visited exactly once.' },
        { title: 'Compare with the program', body: 'If the program returns 6, check whether it skipped the final value, replaced the total instead of adding, or returned before the loop finished. Use the actual code to decide which explanation applies.' },
        { title: 'Test another input', body: 'Try an empty list, a one-value list and a list containing 0. Decide what each should return before running it. Add another case when the teacher identifies a relevant boundary or assumption.' },
      ]),
      prose('ask-about-reasoning', 'Ask about the decision behind a change', 'When the teacher suggests a correction, ask which behavior it changes and why. Re-run the original example and another suitable case. Keep a short note of the error and the principle involved. A program producing the expected output once does not show that every possible input is handled.'),
      prose('coding-board', 'Use diagrams for the part that is difficult to see', 'Flowchart shapes and connectors can show branches and loops. A table can record variable values over successive steps. Separate pages can hold the problem, a trace and a revised approach. This is especially useful when the code looks compact but the sequence of changes is unclear. Participation controls determine when students can edit the shared board.'),
      prose('coding-next-task', 'Choose a small independent follow-up', 'Change one input or requirement and predict the result. Write down whether the new difficulty concerns syntax, the algorithm, data or the environment. Use the completed lesson’s private question area for a focused explanation request. Keep the relevant error text and a short attempt available for the next class.'),
      related('choose-an-online-teacher', 'study-between-lessons'),
    ],
  },
  'plan-your-exam-revision': {
    body: 'An exam revision plan should connect the material you need to cover with the time you have and the difficulties shown by your own practice. A long timetable is not useful if it leaves no room to check an answer or revisit a weak topic.\n\nUse the official syllabus, assessment instructions and permitted resources for your exam. Use the planning structure below to turn those requirements and your practice attempts into the next useful task.',
    sections: [
      steps('map-the-work', 'Map the work before filling a timetable', 'Start with the assessment you are actually preparing for.', [
        { title: 'List the relevant topics', body: 'Use the current syllabus or course guidance. Break broad areas into tasks you can practice, such as interpreting a graph, explaining a process or structuring a particular type of answer.' },
        { title: 'Check your starting point', body: 'Try a small selection of appropriate questions and keep the working. Mark topics you can handle independently, topics that need a prompt and topics you cannot yet start.' },
        { title: 'Choose a realistic priority', body: 'Consider the assessment requirements, the time remaining and the nature of the difficulty. Ask a teacher to help you prioritize when the gap is unclear. Avoid spending all your time repeating a familiar topic simply because it feels comfortable.' },
      ]),
      cards('revision-session', 'Give each study period a purpose', 'A useful study period includes an attempt and a review, with the task size adjusted to your available time.', [
        { title: 'A clear target', body: 'Write a task such as “Explain the steps for solving two linear equations” or “Plan one answer using the required structure”. Keep the target small enough to assess.' },
        { title: 'Independent practice', body: 'Work without immediately copying a model answer. Use the permitted resources for the kind of practice you are doing and note when you needed a hint.' },
        { title: 'A review decision', body: 'Check the attempt against appropriate feedback or marking guidance. Decide what to repeat, what to ask about and what can move to a later review.' },
      ]),
      prose('practice-feedback', 'Separate the kinds of mistakes', 'Record whether an error came from missing knowledge, misunderstanding the instruction, selecting a method, carrying out a calculation or expressing the answer. A teacher can respond more precisely to “I misread what the graph axis represented” than to “I lost marks on graphs”. Where marking guidance is available, read why a step earns credit rather than only comparing the final answer.'),
      prose('example-week', 'An example of an adjustable revision week', 'Choose a priority topic, complete a short attempt and review it. Use a lesson to address a specific uncertainty, then try a fresh task independently on another day. Leave space to revisit a previous topic and update your priorities. Reduce the number of tasks if the plan repeatedly leaves no time for review. The schedule should reflect your other commitments and the actual assessment date.'),
      prose('use-a-teacher', 'Bring the evidence to your teacher', 'Share the relevant syllabus topic, an attempted question and the point where your approach broke down. Ask for an explanation and a suitable next task. A live lesson can help you work through the difficulty; it does not replace the official assessment rules or guarantee a grade. Use the completed lesson’s question area if you need to clarify the feedback later.'),
      related('learning-mathematics-online', 'study-between-lessons'),
    ],
  },
  'teacher-profile-guide': {
    body: 'A useful teaching profile helps a learner decide whether your offer suits their starting level, purpose and schedule. It should make the practical details easy to understand and describe your experience accurately. A long list of broad claims can leave the most important questions unanswered.\n\nUse this guide to prepare content for your teacher account. Teacher access, profile review and any requested verification are handled through the platform’s onboarding process. Contact the team if you do not yet have teacher access.',
    sections: [
      steps('profile-structure', 'Give the profile a clear structure', 'Write for a learner trying to assess a particular lesson, not for every possible audience at once.', [
        { title: 'Say who you teach', body: 'Identify the subjects, teaching language and starting level you are equipped to support. Explain relevant prerequisites or the kind of learner who would benefit from your approach.' },
        { title: 'Connect experience to the offer', body: 'Describe relevant teaching or subject experience in accurate terms. Explain how it informs your lessons. Present qualifications precisely and use the required review workflow for supporting documents.' },
        { title: 'Explain what happens in a lesson', body: 'Describe a typical explanation, activity or practice task. Mention how you check understanding and what preparation a learner may need.' },
        { title: 'Make the practical details usable', body: 'Review lesson format, duration, availability, time zone and price wherever these are published. Keep the profile consistent with the actual offers a student can book.' },
      ]),
      prose('profile-example', 'Example: describe an approach concretely', 'A profile template might say: “I help learners work through introductory algebra. We begin with an attempted example, identify the step that is unclear and use a worked problem before independent practice. Please bring your current topic and any method your course requires.” Adapt this sample wording to your own teaching focus and actual experience.'),
      cards('profile-review', 'Review before submitting', 'Read the profile as if you were choosing a lesson for the first time.', [
        { title: 'Specific and accurate', body: 'Replace vague superlatives with a clear explanation of your subject focus and approach. Do not promise a grade, certification, admission outcome or guaranteed income.' },
        { title: 'Readable and consistent', body: 'Use short paragraphs and familiar language. Check that the teaching language, level and offer descriptions agree. Correct dates, spelling and unavailable lesson references.' },
        { title: 'Appropriate for public viewing', body: 'Use a suitable profile image and public introduction. Keep identity documents, private contact information and student details out of your biography or public demo material.' },
      ]),
      prose('demo-content', 'If you publish a demo or teaching introduction', 'Choose one small idea and explain it clearly. Show enough of your approach for a learner to follow an example. Use only material you can lawfully share and avoid exposing a student’s private work or identity. A demo should support the offer, not imply that every future lesson will be identical.'),
      prose('keep-current', 'Keep the profile connected to your teaching', 'Update the information when your subject focus, availability or lesson offer changes. Review the published result after the relevant approval steps. If the profile is not visible or an update needs attention, use the account guidance or contact the team. Accurate, current information makes it easier for learners to choose with realistic expectations.'),
      related('plan-your-first-online-class', 'teach-with-a-shared-whiteboard'),
    ],
  },
  'plan-your-first-online-class': {
    body: 'A clear online lesson plan connects the goal, explanation, student activity and follow-up. Preparing every minute as a long presentation can leave little room to discover what the learner actually understands. Plan the key decisions as well as the material you intend to show.\n\nThe structure below is an example to adapt to your subject, lesson duration and class format. Choose the sequence and task size that suit the learners and the time available.',
    sections: [
      steps('lesson-structure', 'A reusable lesson structure', 'Choose the scope so there is time for the learner to attempt something independently.', [
        { title: 'Establish the starting point', body: 'Ask the learner to explain or attempt a small task. Use it to identify what they already know and where your planned explanation should begin.' },
        { title: 'Explain one main idea', body: 'Introduce the concept with a worked example, demonstration or short discussion. Show the reasoning in stages and check the meaning of important terms.' },
        { title: 'Practice with support', body: 'Offer a related task and ask the learner to explain the next step. Use hints that address the uncertainty, then reduce the support as appropriate.' },
        { title: 'Check an independent attempt', body: 'Change the example or context so the learner must apply the idea. Look at the reasoning as well as the final result. Decide whether to extend the task or revisit an earlier step.' },
        { title: 'Recap and agree the next task', body: 'Ask for a short explanation of what was learned. Set a manageable follow-up and explain where to find material and raise a private lesson question.' },
      ]),
      cards('prepare-material', 'Prepare only the material you need', 'Organize the essential content and keep optional extensions separate.', [
        { title: 'The explanation', body: 'Prepare a clean worked example and a second representation where useful. Check images, equations, links and file readability before the lesson.' },
        { title: 'The student task', body: 'Choose an attempt you can review in the time available. Decide what evidence would show understanding and which common mistake you want to discuss.' },
        { title: 'The extension or fallback', body: 'Have a suitable next task if the initial work is secure, and a simpler explanation if it is not. Prepare a way to continue verbally if a visual aid becomes unavailable.' },
      ]),
      prose('individual-group', 'Adapt for individual and group teaching', 'An individual lesson can spend more time on one learner’s attempt. A group class needs a participation plan: decide how students will respond, when to use chat or board editing and how to check more than the most confident participant. Use the class controls deliberately and explain when students can contribute. Do not assume every student has the same device or connection.'),
      prose('first-class-example', 'Example: a fractions lesson', 'Begin by asking the learner to represent one half. Show how the same whole can be divided into quarters and connect the drawing to 1/2 = 2/4. Work through 1/2 + 1/4, then invite an attempt at 2/3 + 1/6. Discuss the reasoning behind the common denominator and finish with a suitable independent task. Adjust the difficulty to the learner’s actual response.'),
      prose('class-follow-up', 'Close the loop after teaching', 'Share the resources and assignment you intend students to use. If a class was recorded, review its publication and access before directing learners to it. Review private post-class questions in the class workspace and class-related support requests through teacher Support. Keep the next task specific enough that a learner can start it without reconstructing the entire lesson.'),
      related('teach-with-a-shared-whiteboard', 'teacher-profile-guide'),
    ],
  },
  'teach-with-a-shared-whiteboard': {
    body: 'A shared whiteboard is useful when the page makes the explanation easier to follow. Start with the teaching decision: what does the learner need to see, compare or attempt? Then choose the drawing, text, shape or mathematical tool that supports that task.\n\nSapiovian supports multiple pages, freehand work, text, shapes and connectors, equations, graphs, matrices, tables and imported material. The available student tools depend on the teacher’s participation settings. Choose a teaching pattern below and adapt it to the idea you need to explain.',
    sections: [
      steps('organize-pages', 'Organize the lesson across pages', 'Give each page a clear job and leave room for the learner’s working.', [
        { title: 'Open with the question', body: 'Show the topic, the task and any information needed to begin. Avoid placing the complete solution on the same page before the learner has had an opportunity to think.' },
        { title: 'Build the explanation', body: 'Use a page for the worked example. Add steps in a clear order, keep labels close to what they describe and check that the text remains readable at the students’ viewing size.' },
        { title: 'Create space for practice', body: 'Use another page or an uncluttered area for the student attempt. Enable editing when the activity calls for it, then review the work without crowding the explanation.' },
        { title: 'Keep a useful recap', body: 'Finish with the main relationship, method or diagram and a small next task. Use the available save and export controls appropriately, and direct learners to the material they are permitted to access.' },
      ]),
      cards('choose-tools', 'Choose the tool for the idea', 'Different tools make different kinds of relationships visible.', [
        { title: 'Shapes and connectors', body: 'Use a flowchart to show a process, a callout to explain a decision or connected shapes to show relationships. Keep labels short enough to read and avoid relying on color alone to communicate meaning.' },
        { title: 'Equations, graphs and tables', body: 'Place a mathematical expression beside the graph or values it describes. Ask the learner to connect a change in one representation to what they see in another.' },
        { title: 'Images and PDF material', body: 'Bring a relevant extract onto the board and annotate the part under discussion. Check that the imported content is readable and that you have permission to use it.' },
      ]),
      prose('three-teaching-patterns', 'Three examples to adapt', 'For mathematics, draw equivalent fractions and connect each drawing to its equation. For language practice, show a short dialogue with a few expressions the learner can replace. For coding, use a table of variable values and a connector diagram to trace a branch or loop. In each case, add a new example that asks the learner to apply the relationship.'),
      prose('participation', 'Make participation expectations explicit', 'Tell learners whether they should watch, respond verbally, use chat or edit the board. A student can interpret a view-only tool as a fault if the class expectations are unclear. When you enable editing, give a precise task and enough space to complete it. Review contributions respectfully and keep private questions in the relevant private channel.'),
      prose('board-readability', 'Review the page from the learner’s view', 'Use a consistent reading order, short labels and enough spacing between steps. Check that equations and imported pages are legible without unnecessary zooming. A learner may be viewing on a smaller display than the teacher. Before moving on, ask a content question that checks understanding rather than only asking whether everyone can see the board.'),
      related('plan-your-first-online-class', 'learning-mathematics-online', 'learning-coding-online'),
    ],
  },
};

const guidePages = Object.fromEntries(RESOURCE_INDEX.map(item => [item.slug, {
  ...ARTICLES[item.slug], title: item.title, summary: item.summary, eyebrow: item.audience === 'Teachers' ? 'Teaching resource' : 'Learning resource', pageType: 'page',
  seo: { metaTitle: item.title, metaDescription: item.summary }, parent: { label: 'All learning resources', url: '/resources' },
  actions: item.audience === 'Teachers' ? [{ label: 'Explore teaching on Sapiovian', url: '/for-teachers' }] : [{ label: 'Explore teacher profiles', url: '/teachers' }],
} satisfies PublicContentPage]));

const resourceCards = (slugs: ResourceSlug[]) => slugs.map(slug => {
  const item = RESOURCE_INDEX.find(entry => entry.slug === slug)!;
  return { title: item.title, body: item.summary, label: `Read: ${item.title}`, url: resourceUrl(slug) };
});

export const RESOURCE_CONTENT: Record<string, PublicContentPage> = {
  ...guidePages,
  resources: {
    title: 'Practical guides for learning and teaching online.',
    summary: 'Prepare for a lesson, explore a subject and build a useful next step with original examples, checklists and teaching guides.',
    body: 'These resources help you make the decisions around a lesson and work through examples at your own pace. Start with the topic closest to your current need. Learner guides include preparation, mathematics, language practice, coding and exam revision; teacher guides cover profiles, lesson planning and the shared whiteboard.\n\nUse the examples alongside your teacher’s instructions and adapt the tasks to your starting level. Published teacher profiles and offers show the subjects, schedules and lessons currently available to book.',
    eyebrow: 'Learning resources', pageType: 'page', seo: { metaTitle: 'Learning and teaching resources' },
    actions: [{ label: 'Find a teacher', url: '/teachers' }, { label: 'Get platform help', url: '/help' }],
    sections: [
      cards('getting-started', 'Choose and prepare', 'Turn a broad learning intention into a lesson you can prepare for.', resourceCards(['choose-an-online-teacher', 'prepare-for-your-first-lesson'])),
      cards('subject-guides', 'Learn through a concrete example', 'Explore a way to approach the topic, then compare the available teacher offers for the subject and level you need.', resourceCards(['learning-mathematics-online', 'language-conversation-practice', 'learning-coding-online'])),
      cards('study-skills', 'Keep the work moving between lessons', 'Use your practice attempts to decide what needs attention next.', resourceCards(['study-between-lessons', 'plan-your-exam-revision'])),
      cards('teaching-resources', 'Prepare your teaching workspace', 'Make your offer clear and organize a class that includes explanation, practice and follow-up.', resourceCards(['teacher-profile-guide', 'plan-your-first-online-class', 'teach-with-a-shared-whiteboard'])),
      { blockId: 'need-help', type: 'cta', title: 'Looking for help with the platform?', body: 'For sign-in, booking status, classroom access and billing questions, use the help center. For a question about a lesson, open the completed lesson and use “Ask the teacher”.', links: [{ label: 'Open the help center', url: '/help' }, { label: 'Read frequently asked questions', url: '/faq' }] },
    ],
  },
};
