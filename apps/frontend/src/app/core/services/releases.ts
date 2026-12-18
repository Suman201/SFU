import { HttpClient, HttpContext } from '@angular/common/http';
import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { type Route } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { QUIET_ERROR } from '@sapiovian/error-ui';
import { AuthService } from './auth.service';
import { RELEASE_KEYS, type PublicReleases, type ReleaseFeature } from '@native-sfu/contracts';
import { API_BASE_URL } from './app-environment';

@Injectable({ providedIn: 'root' })
export class Releases {
  private readonly state = signal<PublicReleases>({ revision: 0, paused: [] });
  private ensure?: () => Promise<void>;
  allowed(key: ReleaseFeature) { return !this.state().paused.includes(key); }

  initialize() {
    if (this.ensure) return this.ensure();
    const http = inject(HttpClient);
    const destroy = inject(DestroyRef);
    const browser = typeof document !== 'undefined';
    const auth = browser ? inject(AuthService) : null;
    let account = auth?.user()?.id;
    let sequence = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: Promise<void>;
    const refresh = () => { if (!document.hidden) pending = load(); };
    const load = async () => {
      const request = ++sequence;
      clearTimeout(timer);
      let wait = 30000;
      try {
        const response = await firstValueFrom(http.get<PublicReleases | { data: PublicReleases }>(
          API_BASE_URL + '/releases', { context: new HttpContext().set(QUIET_ERROR, true), timeout: 5000 }
        ));
        const value = 'data' in response ? response.data : response;
        if (sequence !== request || !Array.isArray(value.paused)) return;
        if (value.revision >= this.state().revision) this.state.set(value);
        if (value.refreshAfterMs) wait = Math.max(250, Math.min(value.refreshAfterMs, wait));
      } catch {
        // Retain the last snapshot only within the same session. The server always enforces the rule.
      } finally {
        if (browser && sequence === request && !destroy.destroyed) timer = setTimeout(refresh, wait);
      }
    };
    this.ensure = () => {
      const next = auth?.user()?.id;
      if (next !== account) {
        account = next;
        this.state.set({ revision: 0, paused: [...RELEASE_KEYS] });
        pending = load();
      }
      return pending;
    };
    pending = load();
    if (auth) {
      effect(() => {
        auth.user();
        untracked(() => { void this.ensure?.(); });
      });
      document.addEventListener('visibilitychange', refresh);
      destroy.onDestroy(() => {
        sequence++;
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', refresh);
      });
    }
    return pending;
  }
}

export function pausedRoutes(key: ReleaseFeature, ...paths: string[]): Route[] {
  return paths.map(path => ({
    path, pathMatch: 'full', data: { feature: key },
    canMatch: [async () => {
      const releases = inject(Releases);
      await releases.initialize();
      return !releases.allowed(key);
    }],
    loadComponent: () => import('../../features/content/paused').then(m => m.Paused)
  }));
}
