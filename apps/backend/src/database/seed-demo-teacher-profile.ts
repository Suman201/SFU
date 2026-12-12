import { existsSync, readFileSync } from 'node:fs';
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { ROLE_PERMISSION_MAP } from '../rbac/rbac.constants';
import { LessonOfferDocument, LessonOfferSchema, LessonSlotDocument, LessonSlotSchema } from '../bookings/booking.schema';
import {
  BatchDocument,
  BatchSchema,
  BatchScheduleDocument,
  BatchScheduleSchema,
  TeacherPublicContentDocument,
  TeacherPublicContentSchema,
  UserDocument,
  UserSchema,
} from './schemas';

/**
 * Seeds one complete local demo teacher so every section of the public profile page has content:
 * photo, cover, headline, bio, subjects, languages, levels, availability, credentials, education,
 * experience, links, a sample intro video, published gallery and demo classes, open group classes and
 * bookable lesson times.
 * Re-running refreshes the same records. Local development or test MongoDB only.
 */
const SEED_ACTOR = 'local:demo-teacher-profile-seed';
const EMAIL = 'arjun-mehta.profile-demo@example.invalid';
const ID = (suffix: string) => `demo-profile-arjun-${suffix}`;
/** A 12-second labelled sample clip kept in the repo; the file name matches the upload naming rule. */
const DEMO_VIDEO_SOURCE = resolve(__dirname, '../../assets/demo/demo-intro.mp4');
const DEMO_VIDEO_FILE = 'intro-00000000-0000-4000-8000-000000000001.mp4';

function loadEnvironment(): void {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const backend = resolve(__dirname, '../..');
  const files = [
    ...[`.env.${nodeEnv}.local`, `.env.${nodeEnv}`, '.env.local', '.env'].map((name) => resolve(backend, name)),
    ...[`.env.${nodeEnv}`, '.env'].map((name) => resolve(backend, '../..', name)),
  ];
  for (const file of files) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (match) process.env[match[1]!] ??= match[2]!.trim().replace(/^['"]|['"]$/g, '');
    }
  }
}

/** The next occurrence of a weekday at a local India time, at least `minDaysAhead` days from now. */
function nextIndiaTime(weekday: number, hour: number, minute: number, minDaysAhead = 1): Date {
  const IST_OFFSET_MS = 330 * 60000;
  const nowIst = new Date(Date.now() + IST_OFFSET_MS);
  const candidate = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() + minDaysAhead, hour, minute));
  while (candidate.getUTCDay() !== weekday) candidate.setUTCDate(candidate.getUTCDate() + 1);
  return new Date(candidate.getTime() - IST_OFFSET_MS);
}

async function main(): Promise<void> {
  loadEnvironment();
  if (!['development', 'test'].includes(process.env.NODE_ENV ?? 'development')) throw new Error('Demo teacher profile data can only be seeded in development or test.');
  const configured = process.env.SEED_MONGODB_URI ?? process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27018/native_sfu';
  const uri = configured.replace('://mongo:27017/', '://127.0.0.1:27018/');
  const target = new URL(uri);
  if (target.protocol !== 'mongodb:' || !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) || /prod/i.test(target.pathname)) {
    throw new Error('This demo seed requires a local development MongoDB database.');
  }
  // Images already shipped with the frontend; absolute so the profile page loads them from the web app.
  const web = (process.env.FRONTEND_URL ?? 'http://localhost:4200').replace(/\/+$/, '');

  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  const users = mongoose.model<UserDocument>(UserDocument.name, UserSchema);
  const contents = mongoose.model<TeacherPublicContentDocument>(TeacherPublicContentDocument.name, TeacherPublicContentSchema);
  const batches = mongoose.model<BatchDocument>(BatchDocument.name, BatchSchema);
  const schedules = mongoose.model<BatchScheduleDocument>(BatchScheduleDocument.name, BatchScheduleSchema);
  const offers = mongoose.model<LessonOfferDocument>(LessonOfferDocument.name, LessonOfferSchema);
  const slots = mongoose.model<LessonSlotDocument>(LessonSlotDocument.name, LessonSlotSchema);
  const now = new Date();

  const existing = await users.findOne({ email: EMAIL }).exec();
  if (existing && existing.tutorReviewerId !== SEED_ACTOR) throw new Error(`The demo email ${EMAIL} is already owned by another account.`);
  const passwordHash = await bcrypt.hash(process.env.SEED_USER_PASSWORD ?? 'Password@12345', 12);
  const user = await users.findOneAndUpdate({ email: EMAIL }, {
    $set: {
      name: 'Arjun Mehta', displayName: 'Arjun Mehta', email: EMAIL,
      headline: 'Conversation-first spoken English and IELTS practice for teens and adults.',
      bio: 'Local demo profile. No real teacher or qualifications are represented. '
        + 'I have taught spoken English for eight years, first in classrooms and now online. Lessons start with real conversation: '
        + 'we notice what feels difficult, practise a clearer way to say it, and you leave with phrases you can use the same day. '
        + 'For IELTS learners we work through speaking parts 1 to 3 with timed practice and specific feedback.',
      avatarUrl: `${web}/assets/images/hero-teacher.webp`,
      coverImageUrl: `${web}/assets/images/sapiovian-learning-banner-v1.webp`,
      location: 'Kochi, India', timezone: 'Asia/Kolkata',
      languages: ['English', 'Hindi', 'Malayalam'],
      skills: ['Spoken English', 'IELTS preparation', 'Business English', 'Grammar'],
      learnerAgeGroups: ['Teens', 'Adults'],
      teachingLevels: ['Beginner', 'Intermediate', 'Advanced'],
      availability: 'Weekday evenings and Saturday mornings (India time).',
      credentials: [
        { title: 'Demo: Certificate in teaching English to adults', issuer: 'Example Teaching Institute', year: '2018' },
        { title: 'Demo: IELTS speaking examiner training', issuer: 'Example Language Board', year: '2021' },
      ],
      education: [
        { title: 'Demo: MA in English Literature', issuer: 'Example University', year: '2016' },
        { title: 'Demo: BA in English', issuer: 'Example College', year: '2014' },
      ],
      experience: [
        { role: 'Online English teacher', organization: 'Independent (demo)', period: '2021 – present', summary: 'One-to-one and small-group spoken English and IELTS speaking lessons.' },
        { role: 'English teacher', organization: 'Example Public School (demo)', period: '2016 – 2021', summary: 'Taught classes 8 to 12 and ran the school debate club.' },
      ],
      socialLinks: [
        { label: 'Free learning resources', url: `${web}/resources` },
        { label: 'Try the shared whiteboard', url: `${web}/whiteboard` },
      ],
      roles: ['TEACHER'], permissions: ROLE_PERMISSION_MAP.TEACHER,
      status: 'active', disabled: false, publicProfileEnabled: true,
      tutorReviewStatus: 'approved', tutorReviewedAt: now, tutorReviewerId: SEED_ACTOR,
      tutorReviewNote: 'Approved only as local development demo data.',
    },
    $setOnInsert: { passwordHash, emailVerifiedAt: now, refreshTokenIds: [] },
    $unset: { deletedAt: 1 },
  }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).exec();
  if (!user) throw new Error('The demo teacher could not be created.');
  const teacherId = user.id as string;

  // Intro video: copied to the same folder the backend streams uploads from (see IntroVideoService).
  const videoRoot = process.env.TUTOR_INTRO_VIDEO_LOCAL_PATH?.trim()
    || join(process.env.PROFILE_MEDIA_LOCAL_PATH ?? './profile-media', 'tutor-introductions');
  const videoDir = resolve(videoRoot, teacherId);
  let videoNote = '';
  try {
    await mkdir(videoDir, { recursive: true });
    await copyFile(DEMO_VIDEO_SOURCE, join(videoDir, DEMO_VIDEO_FILE));
    const { size } = await stat(join(videoDir, DEMO_VIDEO_FILE));
    await users.updateOne({ _id: teacherId }, {
      $set: { tutorIntroVideo: { fileName: DEMO_VIDEO_FILE, mimeType: 'video/mp4', size, durationSeconds: 12 } },
      $unset: { introVideoUrl: 1 },
    }).exec();
    videoNote = `Intro video copied to ${join(videoDir, DEMO_VIDEO_FILE)}.\n`
      + 'If your backend runs in Docker, copy it into the container too (from the project folder):\n'
      + `  docker compose -f infra/docker-compose.dev.yml exec backend mkdir -p /app/profile-media/tutor-introductions/${teacherId}\n`
      + `  docker compose -f infra/docker-compose.dev.yml cp "${DEMO_VIDEO_SOURCE}" backend:/app/profile-media/tutor-introductions/${teacherId}/${DEMO_VIDEO_FILE}`;
  } catch (error) {
    videoNote = `Intro video skipped (${error instanceof Error ? error.message : String(error)}). The profile works without it.`;
  }

  // Published gallery and demo-class items.
  const publicItems = [
    { contentId: ID('gallery-1'), itemType: 'gallery', title: 'The shared whiteboard in a live lesson', description: 'How we work through an example together during class.', mediaType: 'image', publicUrl: `${web}/assets/images/sapiovian-classroom.webp`, thumbnailUrl: `${web}/assets/images/sapiovian-classroom.webp`, tags: ['Classroom'], topics: [] },
    { contentId: ID('gallery-2'), itemType: 'gallery', title: 'Learning from home', description: 'Lessons run in the browser or the desktop app, wherever you study.', mediaType: 'image', publicUrl: `${web}/assets/images/sapiovian-learning-banner-v1.webp`, thumbnailUrl: `${web}/assets/images/sapiovian-learning-banner-v1.webp`, tags: ['Online learning'], topics: [] },
    { contentId: ID('gallery-3'), itemType: 'gallery', title: 'Teaching a live class', description: 'Small groups mean everyone gets time to speak.', mediaType: 'image', publicUrl: `${web}/assets/images/hero-teacher.webp`, thumbnailUrl: `${web}/assets/images/hero-teacher.webp`, tags: ['Group classes'], topics: [] },
    { contentId: ID('demo-1'), itemType: 'demo_class', title: 'Sample class: ordering politely', description: 'A short sample lesson on softening requests in everyday English.', mediaType: 'link', externalUrl: `${web}/resources/language-conversation-practice`, tags: [], topics: ['Polite requests', 'Everyday English'] },
    { contentId: ID('demo-2'), itemType: 'demo_class', title: 'Sample class: IELTS speaking part 1', description: 'Practise short answers with follow-up detail.', mediaType: 'link', externalUrl: `${web}/whiteboard`, tags: [], topics: ['IELTS', 'Fluency'] },
  ];
  for (const [sortOrder, item] of publicItems.entries()) {
    await contents.updateOne({ contentId: item.contentId }, {
      $set: { ...item, teacherId, sortOrder, publishStatus: 'published', publishedAt: now },
      $unset: { deletedAt: 1 },
    }, { upsert: true, runValidators: true }).exec();
  }

  // Open group classes with weekly schedules (fees in INR minor units).
  const year = now.getUTCFullYear();
  const classStart = (days: number) => new Date(Date.UTC(year, now.getUTCMonth(), now.getUTCDate() + days, 0, 0));
  const groupClasses = [
    { id: ID('batch-ielts'), name: 'IELTS Speaking Bootcamp', courseName: 'IELTS preparation', start: classStart(10), weeks: 8, capacity: 6, feeMinor: 240000, days: [['MONDAY', '19:30'], ['THURSDAY', '19:30']] },
    { id: ID('batch-conversation'), name: 'Everyday English Conversations', courseName: 'Spoken English', start: classStart(14), weeks: 10, capacity: 10, feeMinor: 120000, days: [['SATURDAY', '10:00']] },
    { id: ID('batch-business'), name: 'Business English for Meetings', courseName: 'Business English', start: classStart(18), weeks: 6, capacity: 8, feeMinor: 200000, days: [['WEDNESDAY', '20:00']] },
  ] as const;
  for (const item of groupClasses) {
    await batches.updateOne({ _id: item.id }, {
      $set: {
        name: item.name, courseName: item.courseName, teacherId, year: item.start.getUTCFullYear(),
        startDate: item.start, endDate: new Date(item.start.getTime() + item.weeks * 7 * 86400000),
        scheduleTimezone: 'Asia/Kolkata', maxCapacity: item.capacity,
        feeAmount: item.feeMinor / 100, feeMinor: item.feeMinor, feeCurrency: 'INR', currency: 'INR',
        status: 'ACTIVE', isPrivateBooking: false,
      },
      $unset: { deletedAt: 1 },
    }, { upsert: true, runValidators: true }).exec();
    await schedules.deleteMany({ batchId: item.id }).exec();
    await schedules.insertMany(item.days.map(([dayOfWeek, startTime]) => ({ batchId: item.id, dayOfWeek, startTime })));
  }

  // A bookable one-to-one lesson with open times over the next two weeks.
  const offerId = ID('offer-1to1');
  await offers.updateOne({ _id: offerId }, {
    $set: {
      teacherId,
      value: {
        teacherId, title: 'Spoken English · one-to-one', description: 'A focused 45-minute conversation lesson on the situations you choose.',
        durationMinutes: 45, price: { amountMinor: 65000, currency: 'INR' }, netMinor: 65000, taxRateBps: 0, active: true, version: 1,
      },
    },
  }, { upsert: true, runValidators: true }).exec();
  // Refresh only times nobody has reserved; held or booked slots are left untouched.
  await slots.deleteMany({ offerId, status: 'open' }).exec();
  const times = [
    nextIndiaTime(1, 19, 30), nextIndiaTime(2, 19, 30), nextIndiaTime(4, 18, 0),
    nextIndiaTime(6, 9, 0), nextIndiaTime(1, 19, 30, 8), nextIndiaTime(3, 19, 30, 8),
  ];
  await slots.insertMany(times.map((startsAt) => ({ teacherId, offerId, startsAt, endsAt: new Date(startsAt.getTime() + 45 * 60000), status: 'open' })));

  console.log(`Ready: Arjun Mehta (demo) ${web}/teachers/${teacherId}`);
  console.log(videoNote);
  console.log(`Sign in as ${EMAIL} with SEED_USER_PASSWORD (default Password@12345) to edit the profile.`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => mongoose.disconnect());
