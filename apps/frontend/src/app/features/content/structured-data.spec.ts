import { structuredData, type TeacherDetails } from './structured-data';

describe('Public page structured data', () => {
  const url = 'https://school.example/teachers/avery';
  function teacher(): TeacherDetails {
    return {
      profile: {
        displayName: 'Avery Morgan', languages: ['English'], bio: 'I teach algebra.',
        batches: [{ id: 'class-a', title: 'Triangles', subject: 'Geometry', startsAt: '2027-05-01T00:00:00Z',
          feeMinor: 4500, feeCurrency: 'JPY' }]
      },
      subjects: ['Mathematics'],
      lesson: {
        offer: {
          id: 'lesson-a', teacherId: 'avery', active: true, title: 'Algebra', durationMinutes: 30,
          price: { amountMinor: 1245, currency: 'KWD' }, netMinor: 1245, taxRateBps: 0, version: 1, description: ''
        },
        slot: {
          id: 'slot-a', teacherId: 'avery', offerId: 'lesson-a', status: 'open',
          startsAt: '2027-05-01T00:00:00Z', endsAt: '2027-05-01T00:30:00Z'
        }
      }
    };
  }
  const page = (details: TeacherDetails) => JSON.parse(structuredData(url, 'Avery', 'Profile', details))['@graph'].at(-1);

  it('uses source currencies, including zero and three decimal places, and links classes to the instructor', () => {
    const data = page(teacher());
    expect(data.mainEntity.knowsAbout).toEqual(['Mathematics']);
    expect(data.mainEntity.knowsLanguage).toEqual(['English']);
    const [lesson, course] = data.mentions;
    expect(lesson.provider['@id']).toBe(data.mainEntity['@id']);
    expect(lesson.offers.price).toBe(1.245);
    expect(lesson.offers.priceCurrency).toBe('KWD');
    expect(course.hasCourseInstance.instructor).toEqual(lesson.provider);
    expect(course.hasCourseInstance.offers.price).toBe(4500);
    expect(course.hasCourseInstance.offers.priceCurrency).toBe('JPY');
  });

  it('omits unpublished lessons, held or mismatched slots, and prices with missing currencies', () => {
    const details = teacher();
    delete details.profile.batches[0]!.feeCurrency;
    details.lesson!.slot.status = 'held';
    expect(page(details).mentions.length).toBe(1);
    expect(page(details).mentions[0].hasCourseInstance.offers).toBeUndefined();
    details.profile.batches = [];
    details.lesson!.slot.status = 'open';
    details.lesson!.offer.active = false;
    expect(page(details).mentions).toBeUndefined();
    details.lesson!.offer.active = true;
    details.lesson!.slot.offerId = 'different';
    expect(page(details).mentions).toBeUndefined();
    details.lesson = null;
    expect(page(details).mentions).toBeUndefined();
  });

  it('preserves untrusted text without closing the script element or serializing unrelated API fields', () => {
    const attack = '</script><script>alert("bad")</script> & <b>example</b>';
    const details = teacher();
    details.profile.bio = attack;
    Object.assign(details.profile, { email: 'private', promotionTracking: { token: 'hidden' } });
    const raw = structuredData(url, attack, attack, details);
    expect(raw).not.toMatch(/<|private|hidden|promotionTracking|slot-a|netMinor/);
    expect(JSON.parse(raw)['@graph'].at(-1).mainEntity.description).toBe(attack);
  });
});
