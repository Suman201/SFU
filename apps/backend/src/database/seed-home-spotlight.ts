import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { PROMOTION_CURRENCY, PROMOTION_FEES_CENTS } from '@native-sfu/contracts';
import { ROLE_PERMISSION_MAP } from '../rbac/rbac.constants';
import { TeacherPromotionDocument, TeacherPromotionSchema, UserDocument, UserSchema } from './schemas';

const SEED_ACTOR = 'local:home-spotlight-seed';
const teachers = [
  { slug: 'anika-rao', displayName: 'Anika Rao', headline: 'Make the tricky parts of maths feel clear.', skills: ['Mathematics', 'Algebra'], languages: ['English', 'Hindi'], location: 'Bengaluru, India', timezone: 'Asia/Kolkata', bio: 'Work through school and university mathematics with clear examples and space for every question.' },
  { slug: 'daniel-okafor', displayName: 'Daniel Okafor', headline: 'Find your voice, one conversation at a time.', skills: ['English', 'Conversation'], languages: ['English'], location: 'London, United Kingdom', timezone: 'Europe/London', bio: 'Practise everyday English, explore new vocabulary and build confidence in conversation.' },
  { slug: 'sofia-marin', displayName: 'Sofia Marin', headline: 'Build the confidence to speak Spanish.', skills: ['Spanish', 'Languages'], languages: ['Spanish', 'English'], location: 'Valencia, Spain', timezone: 'Europe/Madrid', bio: 'Learn Spanish through useful conversations, listening practice and examples from daily life.' },
  { slug: 'ishaan-shah', displayName: 'Ishaan Shah', headline: 'Think in code. Learn by making things.', skills: ['Coding', 'Python'], languages: ['English', 'Hindi'], location: 'Pune, India', timezone: 'Asia/Kolkata', bio: 'Explore programming fundamentals and learn to trace, try and build small Python projects.' },
  { slug: 'mei-tan', displayName: 'Mei Tan', headline: 'Connect each science question to the world.', skills: ['Science', 'Physics'], languages: ['English', 'Mandarin'], location: 'Singapore', timezone: 'Asia/Singapore', bio: 'Build a clearer understanding of school science and introductory physics through worked examples.' },
];

function loadEnvironment(): void {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const backend = resolve(__dirname, '../..');
  for (const name of [`.env.${nodeEnv}.local`, `.env.${nodeEnv}`, '.env.local', '.env']) {
    const file = resolve(backend, name);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (match) process.env[match[1]!] ??= match[2]!.trim().replace(/^['"]|['"]$/g, '');
    }
  }
  for (const name of [`.env.${nodeEnv}`, '.env']) {
    const file = resolve(backend, '../..', name);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (match) process.env[match[1]!] ??= match[2]!.trim().replace(/^['"]|['"]$/g, '');
    }
  }
}

async function main(): Promise<void> {
  loadEnvironment();
  if (!['development', 'test'].includes(process.env.NODE_ENV ?? 'development')) throw new Error('Home spotlight demo data can only be seeded in development or test.');
  const configured = process.env.SEED_MONGODB_URI ?? process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27018/native_sfu';
  const uri = configured.replace('://mongo:27017/', '://127.0.0.1:27018/');
  const target = new URL(uri);
  if (target.protocol !== 'mongodb:' || !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) || /prod/i.test(target.pathname)) throw new Error('This demo seed requires a local development MongoDB database.');
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  const users = mongoose.model<UserDocument>(UserDocument.name, UserSchema);
  const promotions = mongoose.model<TeacherPromotionDocument>(TeacherPromotionDocument.name, TeacherPromotionSchema);
  const now = new Date();
  const startsAt = new Date(now.getTime() - 60000);
  const endsAt = new Date(now.getTime() + 7 * 86400000);
  const passwordHash = await bcrypt.hash(process.env.SEED_USER_PASSWORD ?? 'Password@12345', 12);

  for (const teacher of teachers) {
    const email = `${teacher.slug}.home-demo@example.invalid`;
    const existing = await users.findOne({ email }).exec();
    if (existing && existing.tutorReviewerId !== SEED_ACTOR) throw new Error(`The demo email ${email} is already owned by another account.`);
    const user = await users.findOneAndUpdate({ email }, {
      $set: {
        name: teacher.displayName, displayName: teacher.displayName, email,
        headline: teacher.headline, bio: `Local demo profile. No real teacher or qualifications are represented. ${teacher.bio}`,
        skills: teacher.skills, languages: teacher.languages, location: teacher.location, timezone: teacher.timezone,
        roles: ['TEACHER'], permissions: ROLE_PERMISSION_MAP.TEACHER,
        status: 'active', disabled: false, publicProfileEnabled: true,
        tutorReviewStatus: 'approved', tutorReviewedAt: now, tutorReviewerId: SEED_ACTOR,
        tutorReviewNote: 'Approved only as local development demo data.',
      },
      $setOnInsert: { passwordHash, emailVerifiedAt: now, credentials: [], education: [], experience: [], socialLinks: [], refreshTokenIds: [] },
      $unset: { deletedAt: 1 },
    }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).exec();
    if (!user) throw new Error('The demo profile could not be created.');
    await promotions.updateOne({ teacherId: user.id, placement: 'marketplace_featured', requestedByUserId: SEED_ACTOR }, {
      $set: {
        teacherName: teacher.displayName, status: 'active', startsAt, endsAt,
        approvedByUserId: SEED_ACTOR, billingStatus: 'paid',
        feeCents: PROMOTION_FEES_CENTS.marketplace_featured, currency: PROMOTION_CURRENCY,
        paymentConfirmedAt: now, paymentConfirmedByUserId: SEED_ACTOR,
        paymentReference: `LOCAL-DEMO-NO-CHARGE-${teacher.slug}`,
        reason: 'Local home-page preview. No payment was processed.',
        adminNote: 'Synthetic paid campaign for local development; no checkout, invoice or gateway transaction exists.',
      },
      $setOnInsert: { promotionId: randomUUID() },
      $unset: { deletedAt: 1, cancelledByUserId: 1 },
    }, { upsert: true, runValidators: true, setDefaultsOnInsert: true }).exec();
    console.log(`Ready: ${teacher.displayName} /teachers/${user.id}`);
  }
  console.log(`Seeded five local demo teachers with active featured campaigns through ${endsAt.toISOString()}. No payment processed.`);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => mongoose.disconnect());
