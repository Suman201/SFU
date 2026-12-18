import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { EUROPEAN_MARKETS, MARKET_GUIDES, SUBJECT_GUIDES, type TeachingCatalogEntry } from '@native-sfu/contracts';
import { guideFilter } from './teacher-guides';

describe('Public teacher guide filters', () => {
  it('matches selected teaching markets only', () => {
    for (const [key, code] of Object.entries(MARKET_GUIDES)) {
      expect(EUROPEAN_MARKETS).toContain(code);
      expect(guideFilter(key, [])).toEqual({ teachingCountries: code });
    }
  });

  it('matches exact subject names and aliases without searching a biography or teaching language', () => {
    const subject: TeachingCatalogEntry = {
      id: '1', kind: 'subject', name: 'School maths', aliases: ['MATHS'], description: '',
      status: 'active', countryCodes: [], sortOrder: 0, version: 1
    };
    const filter = guideFilter('mathematics', [subject, { ...subject, id: '2', name: 'English', aliases: [] }]);
    expect(filter.$or).toEqual([
      { teacherSubjectIds: { $in: ['1'] } }, { 'teachingAreas.subjectIds': { $in: ['1'] } },
      { 'teachingAreas.otherSubjects': expect.any(RegExp) }, { skills: expect.any(RegExp) }
    ]);
    const english = guideFilter('english', []).$or?.find(condition => condition.skills)?.skills;
    expect(english?.test('spoken English')).toBe(true);
    expect(english?.test('I studied English')).toBe(false);
    expect(guideFilter('french', []).$or?.find(condition => condition.skills)?.skills?.test('French horn')).toBe(false);
  });

  it('only accepts curated guide keys', () => {
    for (const key of SUBJECT_GUIDES) expect(guideFilter(key, []).$or).toHaveLength(4);
    for (const value of ['constructor', '__proto__', 'GB', 'unknown', '.*', '', ['english']]) {
      expect(() => guideFilter(value as string, [])).toThrow(BadRequestException);
    }
  });
});
