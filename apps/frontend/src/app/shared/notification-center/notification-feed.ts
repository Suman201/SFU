import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { QUIET_ERROR } from '@sapiovian/error-ui';
import type { InboxNotification } from '@native-sfu/contracts';
import type { Subscription } from 'rxjs';
import { API_BASE_URL } from '../../core/services/app-environment';
import { AuthService } from '../../core/services/auth.service';
import { UiIcon } from '../ui-icon/ui-icon';

interface NotificationItem extends InboxNotification {
  icon: UiIcon['name'];
  read: boolean;
}
const unwrap = <T>(value: T | { data: T }): T =>
  value && typeof value === 'object' && 'data' in value ? value.data : value as T;

@Injectable({ providedIn: 'root' })
export class NotificationFeed {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly account = computed(() => {
    const user = this.auth.user();
    return user ? `${user.id}:${user.role}` : null;
  });
  private generation = 0;
  private request?: Subscription;
  readonly items = signal<NotificationItem[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly unread = computed(() => this.items().filter(item => !item.read).length);

  constructor() {
    effect(() => {
      this.account();
      untracked(() => {
        this.generation++;
        this.request?.unsubscribe();
        this.items.set([]);
        this.loading.set(false);
        this.saving.set(false);
        this.error.set('');
        this.refresh();
      });
    });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.refresh();
    }, 30_000);
    this.destroy.onDestroy(() => { clearInterval(timer); this.request?.unsubscribe(); });
  }

  refresh(): void {
    if (!this.account() || this.loading() || this.saving()) return;
    const generation = this.generation;
    this.loading.set(true);
    this.error.set('');
    this.request = this.http.get<InboxNotification[] | { data: InboxNotification[] }>(`${API_BASE_URL}/notifications/inbox`, {
      context: new HttpContext().set(QUIET_ERROR, true),
    }).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: response => {
        if (generation !== this.generation) return;
        this.items.set(unwrap(response).map(item => ({ ...item, read: !!item.readAt,
          icon: item.category === 'Classes' ? 'calendar' : item.category === 'Bookings' ? 'book' : 'user',
        })));
        this.loading.set(false);
      },
      error: () => {
        if (generation !== this.generation) return;
        this.loading.set(false);
        this.error.set('Notifications could not load. Refresh to try again.');
      },
    });
  }

  markRead(id: string): void { this.read([id]); }
  markAllRead(): void { this.read(this.items().filter(item => !item.read).map(item => item.id)); }

  private read(ids: string[]): void {
    if (!ids.length || !this.account() || this.saving()) return;
    const generation = this.generation;
    this.request?.unsubscribe();
    this.loading.set(false);
    this.saving.set(true);
    this.error.set('');
    this.http.post<{ readIds: string[] } | { data: { readIds: string[] } }>(`${API_BASE_URL}/notifications/inbox/read`, { ids }, {
      context: new HttpContext().set(QUIET_ERROR, true),
    }).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: response => {
        if (generation !== this.generation) return;
        const readIds = new Set(unwrap(response).readIds);
        this.items.update(items => items.map(item => readIds.has(item.id) ? { ...item, read: true } : item));
        this.saving.set(false);
      },
      error: () => {
        if (generation !== this.generation) return;
        this.saving.set(false);
        this.error.set('Read status could not be saved. Refresh notifications and try again.');
      },
    });
  }
}
