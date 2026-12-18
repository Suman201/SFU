import { MARKET_GUIDES, SUBJECT_GUIDES, type TeacherGuide } from '@native-sfu/contracts';
import { RESOURCE_INDEX } from './resource-index';

export const information = ['about', 'how-it-works', 'for-teachers', 'classroom', 'pricing',
  'lesson-delivery', 'resources', 'contact-us', 'help', 'faq'];
export const policies = ['terms', 'privacy-policy', 'refund-policy'];

export const guideKeys: readonly TeacherGuide[] = [...SUBJECT_GUIDES, ...Object.keys(MARKET_GUIDES) as (keyof typeof MARKET_GUIDES)[]];

export function guidePath(key: TeacherGuide) {
  return (Object.hasOwn(MARKET_GUIDES, key) ? '/locations/' : '/subjects/') + key;
}

export function guideLabel(key: string): string {
  if (key === 'united-kingdom') return 'United Kingdom';
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function isGuidePath(path: string): boolean {
  return path === '/subjects' || path === '/locations' || guideKeys.some(key => guidePath(key) === path);
}

export function pagePath(slug: string): string {
  if (slug === 'home') return '/';
  if (slug === 'teacher-marketplace') return '/teachers';
  if (information.includes(slug) || policies.includes(slug)) return '/' + slug;
  if (RESOURCE_INDEX.some(item => item.slug === slug)) return '/resources/' + slug;
  return '/pages/' + slug;
}

export function isPublicPath(path: string): boolean {
  return path === '/' || path === '/teachers' || path === '/download' || isGuidePath(path) ||
    information.includes(path.slice(1)) || policies.includes(path.slice(1)) ||
    /^\/(pages|resources)\/[a-z0-9-]{1,120}$/.test(path) ||
    /^\/teachers\/[a-zA-Z0-9_-]{1,100}$/.test(path);
}

// Only a public, same-site page can replace a canonical. Never retain credentials, filters or fragments.
export function canonicalPath(path: string, preferred: string | undefined, origin: string): string {
  if (preferred && /^(?:https?:\/\/|\/(?!\/))/i.test(preferred)) {
    try {
      const url = new URL(preferred, origin);
      const target = url.pathname.replace(/\/+$/, '') || '/';
      if (url.origin === origin && !url.username && !url.password && isPublicPath(target)) return target;
    } catch { /* An old CMS entry can contain an invalid URL. */ }
  }
  return path;
}
