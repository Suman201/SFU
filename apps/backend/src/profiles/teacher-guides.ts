import { BadRequestException } from '@nestjs/common';
import {
  MARKET_GUIDES, SUBJECT_GUIDES, type SubjectGuide, type TeachingCatalogSnapshot
} from '@native-sfu/contracts';

// These are teaching subjects, not keywords to search for in biographies or names.
const topics: Record<SubjectGuide, string[]> = {
  mathematics: ['Mathematics', 'Maths', 'Math', 'Algebra', 'Geometry', 'Trigonometry', 'Calculus', 'Arithmetic'],
  english: ['English', 'Spoken English', 'Conversational English', 'English language', 'English as a second language'],
  coding: ['Coding', 'Programming', 'Computer programming', 'Python', 'JavaScript', 'Java', 'Web development'],
  python: ['Python', 'Python programming'],
  physics: ['Physics', 'Quantum physics', 'Mechanics'],
  chemistry: ['Chemistry', 'Organic chemistry', 'Inorganic chemistry'],
  biology: ['Biology', 'Microbiology', 'Genetics'],
  french: ['French', 'French language', 'Conversational French']
};

export function guideFilter(key: string, subjects: TeachingCatalogSnapshot['subjects']) {
  if (typeof key !== 'string') throw new BadRequestException('Choose a valid teacher guide.');
  if (Object.hasOwn(MARKET_GUIDES, key)) {
    return { teachingCountries: MARKET_GUIDES[key as keyof typeof MARKET_GUIDES] };
  }
  const subject = SUBJECT_GUIDES.find(slug => slug === key);
  if (!subject) throw new BadRequestException('Choose a valid teacher guide.');
  const names = new RegExp('^(?:' + topics[subject].join('|') + ')$', 'i');
  const ids = subjects.filter(row => [row.name, ...row.aliases].some(name => names.test(name))).map(row => row.id);
  return { $or: [
    { teacherSubjectIds: { $in: ids } }, { 'teachingAreas.subjectIds': { $in: ids } },
    { 'teachingAreas.otherSubjects': names }, { skills: names }
  ] };
}
