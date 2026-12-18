import {
  isCurrencyCode, MAX_MONEY_MINOR, minorToMajor,
  type LessonOffer, type LessonSlot, type PublicTeacherProfile,
} from '@native-sfu/contracts';

export interface TeacherDetails {
  profile: Pick<PublicTeacherProfile, 'displayName' | 'headline' | 'bio' | 'languages' | 'batches'>;
  subjects: string[];
  lesson: { offer: LessonOffer; slot: LessonSlot } | null;
}

function price(amount: number | undefined, currency: string | undefined, url: string) {
  if (amount === undefined || !Number.isSafeInteger(amount) || amount < 0 ||
      amount > MAX_MONEY_MINOR || !isCurrencyCode(currency)) return undefined;
  return { '@type': 'Offer', url, price: minorToMajor(amount, currency), priceCurrency: currency };
}

// Describe exactly the next individual lesson and the classes on the public profile.
// A slot can change at checkout. Never imply that a seat or payment is guaranteed.
function teacherData(url: string, details: TeacherDetails) {
  const { profile, subjects, lesson } = details;
  const provider = { '@id': url + '#teacher' };
  const mentions: object[] = [];
  if (lesson?.offer.active && lesson.slot.status === 'open' && lesson.offer.id === lesson.slot.offerId) {
    const { offer } = lesson;
    mentions.push({
      '@type': 'Service', name: offer.title, provider,
      serviceType: 'Individual online lesson',
      description: offer.durationMinutes + ' minute online lesson with ' + profile.displayName,
      offers: price(offer.price.amountMinor, offer.price.currency, url)
    });
  }
  for (const batch of profile.batches) {
    mentions.push({
      '@type': 'Course', name: batch.title, about: batch.subject, provider,
      hasCourseInstance: {
        '@type': 'CourseInstance', name: batch.title, courseMode: 'online', instructor: provider,
        startDate: batch.startsAt, offers: price(batch.feeMinor, batch.feeCurrency, url)
      }
    });
  }
  return {
    mainEntity: {
      '@type': 'Person', ...provider, url, name: profile.displayName, jobTitle: 'Teacher',
      description: profile.bio || profile.headline || undefined,
      knowsAbout: subjects.length ? subjects : undefined,
      knowsLanguage: profile.languages.length ? profile.languages : undefined
    },
    mentions: mentions.length ? mentions : undefined
  };
}

export interface GuideEntry { name: string; path: string }

function guideData(origin: string, path: string, title: string, entries: GuideEntry[]) {
  const [, section, key] = path.split('/');
  const trail = [
    { name: 'Home', item: origin + '/' },
    { name: section === 'subjects' ? 'Subjects' : 'Locations', item: origin + '/' + section }
  ];
  if (key) trail.push({ name: title, item: origin + path });
  return {
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((entry, index) => ({ '@type': 'ListItem', position: index + 1, ...entry }))
    },
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: entries.map((entry, index) => ({
        '@type': 'ListItem', position: index + 1, name: entry.name, url: origin + entry.path
      }))
    }
  };
}

export function structuredData(url: string, title: string, description: string, teacher?: TeacherDetails, entries?: GuideEntry[]) {
  const { origin, pathname } = new URL(url);
  const organization = { '@id': origin + '/#organization' };
  const site = { '@id': origin + '/#website' };
  const type = teacher ? 'ProfilePage' : pathname === '/about' ? 'AboutPage' :
    pathname === '/contact-us' ? 'ContactPage' :
    entries || ['/teachers', '/resources'].includes(pathname) ? 'CollectionPage' : 'WebPage';
  const graph = [
    {
      '@type': 'Organization', ...organization, name: 'Sapiovian', url: origin + '/',
      logo: origin + '/assets/brand/sapiovian-mark.png'
    },
    { '@type': 'WebSite', ...site, name: 'Sapiovian', url: origin + '/', publisher: organization },
    {
      '@type': type, '@id': url + '#page', url, name: title, description,
      inLanguage: 'en', isPartOf: site, ...(teacher && teacherData(url, teacher)),
      ...(entries && guideData(origin, pathname, title, entries))
    }
  ];
  // Script data is raw HTML text during SSR, even with a non-executable MIME type.
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}
