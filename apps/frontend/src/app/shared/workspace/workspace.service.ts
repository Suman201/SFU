import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, type ActivatedRouteSnapshot } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';

/** Presentation only: the router guards and server permissions still own access. */
@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  readonly pageTitle = computed(() => {
    this.url();
    let route: ActivatedRouteSnapshot | null = this.router.routerState?.snapshot.root ?? null;
    let title = '';
    while (route) {
      if (typeof route.title === 'string') title = route.title;
      route = route.firstChild;
    }
    return title || 'Sapiovian';
  });
  readonly active = computed(() => {
    if (!['student', 'teacher'].includes(this.auth.role() ?? '')) return false;
    const path = this.url().split(/[?#]/)[0] ?? '/';
    return (
      /^\/(student|teacher)\/(?!login(?:\/|$))/.test(path) ||
      /^\/account\/(settings|billing)$/.test(path) ||
      /^\/(calendar|class-library|bookings)(\/|$)/.test(path) ||
      /^\/payments\/(?!test-checkout(?:\/|$))/.test(path)
    );
  });
}
