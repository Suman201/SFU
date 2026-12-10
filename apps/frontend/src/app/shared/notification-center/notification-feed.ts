import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { UiIcon } from '../ui-icon/ui-icon';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  icon: UiIcon['name'];
  path: string;
  read: boolean;
}

/** Static onboarding notices until the unified notification API is connected. */
@Injectable({ providedIn: 'root' })
export class NotificationFeed {
  private readonly auth = inject(AuthService);
  private readonly accountId = computed(() => this.auth.user()?.id);
  private readonly readIds = signal<ReadonlySet<string>>(new Set());
  readonly items = computed<NotificationItem[]>(() => {
    const teacher = this.auth.role() === 'teacher';
    const role = teacher ? 'teacher' : 'student';
    const readIds = this.readIds();
    return [
      {
        id: 'profile', title: teacher ? 'Make your teaching profile stand out' : 'Make your profile your own',
        body: teacher ? 'Add your subjects, experience and introduction so learners can get to know you.' : 'Add your learning interests and a short introduction to your profile.',
        category: 'Profile', icon: 'user' as const, path: `/${role}/profile`, read: false,
      },
      {
        id: 'calendar', title: 'Your schedule, in one place',
        body: 'View your classes and lesson bookings together in your calendar.',
        category: 'Classes', icon: 'calendar' as const, path: '/calendar', read: false,
      },
      {
        id: 'lessons', title: teacher ? 'Set up your lessons' : 'Find your next teacher',
        body: teacher ? 'Choose lesson durations, pricing and availability for learners to book.' : 'Explore teachers by subject, learning level and availability.',
        category: teacher ? 'Bookings' : 'Learning', icon: 'book' as const,
        path: teacher ? '/teacher/bookings/availability' : '/teachers', read: false,
      },
      {
        id: 'security', title: 'Keep your account up to date',
        body: 'Review your sign-in details and account preferences whenever you need to.',
        category: 'Account', icon: 'settings' as const, path: '/account/settings', read: true,
      },
      {
        id: 'welcome', title: 'Welcome to Sapiovian',
        body: teacher ? 'Your teaching workspace brings your classes, learners and resources together.' : 'Your learning workspace brings your classes, teachers and resources together.',
        category: 'Getting started', icon: 'grid' as const, path: `/${role}/dashboard`, read: true,
      },
    ].map(item => ({ ...item, read: item.read || readIds.has(item.id) }));
  });
  readonly unread = computed(() => this.items().filter(item => !item.read).length);

  constructor() {
    // Read state belongs to the current account and lasts for this page session.
    effect(() => { this.accountId(); this.readIds.set(new Set()); });
  }

  markRead(id: string): void { this.readIds.update(ids => new Set([...ids, id])); }
  markAllRead(): void { this.readIds.set(new Set(this.items().map(item => item.id))); }
}
