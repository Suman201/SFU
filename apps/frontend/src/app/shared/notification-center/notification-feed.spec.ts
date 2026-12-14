import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService, type AuthUser } from '../../core/services/auth.service';
import { API_BASE_URL } from '../../core/services/app-environment';
import { NotificationFeed } from './notification-feed';

const account = (id: string): AuthUser => ({ id, name: id, email: `${id}@example.test`, role: 'student', roles: ['student'], permissions: [] });
const notice = (id: string) => ({ id, title: 'Class rescheduled', body: 'Open your calendar for the updated time.', category: 'Classes', path: '/calendar', createdAt: '2026-12-11T08:00:00Z' });
describe('account notification feed', () => {
  let feed: NotificationFeed;
  let http: HttpTestingController;
  let user: ReturnType<typeof signal<AuthUser | null>>;
  beforeEach(() => {
    user = signal<AuthUser | null>(null);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { user } }] });
    feed = TestBed.inject(NotificationFeed);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });
  afterEach(() => http.verify());
  const signIn = (id: string) => { user.set(account(id)); TestBed.tick(); return http.expectOne(`${API_BASE_URL}/notifications/inbox`); };

  it('shows an honest empty state and only loads updates for signed-in accounts', () => {
    http.expectNone(`${API_BASE_URL}/notifications/inbox`);
    expect(feed.unread()).toBe(0);
    signIn('learner').flush({ data: [] });
    expect(feed.items()).toEqual([]);
    expect(feed.loading()).toBeFalse();
  });

  it('keeps unread state on a failed save and confirms successful reads with the server', () => {
    signIn('learner').flush({ data: [notice('class:own')] });
    feed.markAllRead();
    const failed = http.expectOne(`${API_BASE_URL}/notifications/inbox/read`);
    expect(failed.request.body).toEqual({ ids: ['class:own'] });
    failed.flush({}, { status: 503, statusText: 'Unavailable' });
    expect(feed.unread()).toBe(1);
    expect(feed.error()).toContain('could not be saved');
    feed.markAllRead();
    http.expectOne(`${API_BASE_URL}/notifications/inbox/read`).flush({ data: { readIds: ['class:own'] } });
    expect(feed.unread()).toBe(0);
    feed.refresh();
    http.expectOne(`${API_BASE_URL}/notifications/inbox`).flush({ data: [{ ...notice('class:own'), readAt: '2026-12-11T08:10:00Z' }] });
    expect(feed.unread()).toBe(0);
  });

  it('does not apply an earlier account’s pending read to a newly signed-in account', () => {
    signIn('first').flush([notice('class:shared-id')]);
    feed.markAllRead();
    const pending = http.expectOne(`${API_BASE_URL}/notifications/inbox/read`);
    signIn('second').flush([notice('class:shared-id')]);
    pending.flush({ readIds: ['class:shared-id'] });
    expect(feed.unread()).toBe(1);
    user.set(null); TestBed.tick();
    expect(feed.items()).toEqual([]);
    expect(feed.error()).toBe('');
  });

  it('offers recovery on a failed fetch without inventing onboarding notifications', () => {
    signIn('learner').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(feed.error()).toContain('could not load');
    expect(feed.items()).toEqual([]);
    feed.refresh();
    http.expectOne(`${API_BASE_URL}/notifications/inbox`).flush([notice('class:real')]);
    expect(feed.error()).toBe('');
    expect(feed.unread()).toBe(1);
  });
});
