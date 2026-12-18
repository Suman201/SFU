import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { DateTimePicker } from '../../../../../frontend/src/app/shared/date-time-picker/date-time-picker';
import { activeRelease, defaultReleaseRule, GLOBAL_RELEASES, RELEASE_AUDIENCES, RELEASE_PREREQUISITES,
  releaseSummary, type ReleaseAccount, type ReleaseAudience, type ReleasePreview,
  RELEASE_FEATURES, RELEASE_KEYS, type AdminReleases, type ReleaseDecision, type ReleaseFeature } from '@native-sfu/contracts';
import { AdminOperationsApi, adminOperationError } from '../../core/services/admin-operations-api.service';
import { AuthService } from '../../core/services/auth.service';
import { AdminIcon } from '../../shared/admin-icon';
import { TableScroll } from '../../../../../frontend/src/app/shared/table-scroll/table-scroll';

@Component({
  selector: 'sfu-admin-releases',
  imports: [DateTimePicker, DatePipe, FormsModule, AdminIcon, TableScroll],
  templateUrl: './releases.html',
  styleUrls: ['../../shared/admin-operations.scss', './releases.scss'],
})
export class Releases {
  private readonly api = inject(AdminOperationsApi);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly review = viewChild.required<ElementRef<HTMLDialogElement>>('review');
  protected readonly data = signal<AdminReleases | null>(null);
  protected readonly canManage = computed(() => this.data()?.canManage && this.auth.isSuperAdmin());
  protected readonly features = RELEASE_FEATURES;
  protected readonly keys = RELEASE_KEYS;
  protected readonly audiences = Object.entries(RELEASE_AUDIENCES);
  protected readonly required = RELEASE_PREREQUISITES;
  protected readonly global = GLOBAL_RELEASES;
  protected readonly summary = releaseSummary;

  protected draftSummary() {
    return releaseSummary({ ...this.rule, betaIds: this.beta.map(account => account.id) });
  }

  protected historyText(text: string) {
    return text.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g,
      time => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }));
  }
  protected readonly timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  protected readonly preview = signal<ReleasePreview | null>(null);
  protected readonly checking = signal(false);
  protected readonly lookup = signal(false);
  protected email = '';
  protected beta: ReleaseAccount[] = [];
  protected rule = defaultReleaseRule();
  protected configure = false;
  protected scheduled = false;
  protected starts = '';
  protected ends = '';
  protected parent = '';
  private boundary?: ReturnType<typeof setTimeout>;

  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly draft = signal<ReleaseDecision | null>(null);
  protected readonly history = signal(false);
  protected readonly filter = signal('all');
  protected readonly query = signal('');
  protected readonly rows = computed(() => {
    const data = this.data();
    const query = this.query().trim().toLowerCase();
    return RELEASE_KEYS.filter(key => {
      const group = this.filter();
      return (group === 'all' || (group === 'paused' && data?.paused.includes(key)) ||
        (group === 'setup' && data?.setupRequired.includes(key)) ||
        (group === 'scheduled' && data?.plans[key]?.schedule) ||
        (group === 'targeted' && this.current(key).audience !== 'everyone') ||
        (group === 'blocked' && data?.blockedBy[key]?.length)) &&
        RELEASE_FEATURES[key].join(' ').toLowerCase().includes(query);
    });
  });
  protected reason = '';
  protected stale = false;

  constructor() {
    this.destroy.onDestroy(() => clearTimeout(this.boundary));
    this.refresh();
  }

  protected current(key: ReleaseFeature) {
    const data = this.data();
    const plan = data?.plans[key];
    return data && plan ? activeRelease(plan, Date.parse(data.serverTime)) : defaultReleaseRule();
  }

  protected names(keys: ReleaseFeature[] = []) {
    return keys.map(key => this.features[key][0]).join(', ');
  }

  protected nextDependencies(key: ReleaseFeature) {
    return this.keys.filter(k => k !== key && !this.required[key]?.includes(k) && !this.rule.dependencies.includes(k));
  }

  private accept(result: AdminReleases) {
    this.data.set(result);
    this.stale = false;
    clearTimeout(this.boundary);
    const now = Date.parse(result.serverTime);
    const times = Object.values(result.plans).flatMap(plan => [plan.schedule?.startsAt, plan.schedule?.endsAt])
      .map(time => time ? Date.parse(time) : 0).filter(time => time > now);
    if (times.length) {
      this.boundary = setTimeout(() => {
        if (this.draft() || this.checking()) {
          this.stale = true;
          this.error.set('A release boundary has passed. Close this dialog and refresh before continuing.');
        } else this.refresh();
      }, Math.min(2147483647, Math.min(...times) - now + 100));
    }
  }

  protected lookupEmail() {
    const email = this.email.trim();
    if (!email || this.lookup() || this.busy() || !this.canManage()) return;
    this.lookup.set(true);
    this.error.set('');
    this.preview.set(null);
    this.api.releaseAccount(email).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.lookup.set(false))).subscribe({
      next: account => {
        if (account.revision !== this.data()?.revision) {
          this.stale = true;
          this.error.set('Settings changed. Close this dialog and refresh the list.');
          return;
        }
        if (this.checking()) {
          this.preview.set(account);
        } else {
          if (!this.beta.some(item => item.id === account.id)) this.beta = [...this.beta, account];
          this.email = '';
        }
      },
      error: e => this.error.set(adminOperationError(e))
    });
  }

  protected inspect() {
    this.error.set('');
    this.checking.set(true);
    this.preview.set(null);
    this.email = '';
    this.open();
  }

  private open() {
    const dialog = this.review().nativeElement;
    dialog.showModal();
    requestAnimationFrame(() => {
      if (dialog.open) {
        dialog.scrollTop = 0;
        dialog.querySelector('.dialog-body')?.scrollTo(0, 0);
        dialog.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
      }
    });
  }

  protected audienceChanged(value: ReleaseAudience) {
    this.rule.audience = value;
    if (value === 'everyone' || value === 'beta') this.rule.percentage = 100;
    if (value === 'everyone') this.beta = [];
    this.email = '';
  }

  protected dependency(value: string) {
    const key = value as ReleaseFeature;
    this.rule.dependencies = this.rule.dependencies.includes(key)
      ? this.rule.dependencies.filter(k => k !== key) : [...this.rule.dependencies, key];
    this.parent = '';
  }

  private local(iso?: string) {
    if (!iso) return '';
    const date = new Date(iso);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  protected rollout(key: ReleaseFeature) {
    const data = this.data();
    if (!data || this.stale || this.busy() || !this.canManage()) return;
    this.configure = true;
    const slot = data.plans[key]?.schedule;
    this.scheduled = !!slot && Date.parse(slot.startsAt) > Date.parse(data.serverTime);
    this.starts = this.scheduled ? this.local(slot?.startsAt) : '';
    this.ends = this.scheduled ? this.local(slot?.endsAt) : '';
    this.rule = structuredClone(this.scheduled && slot ? slot.rule : this.current(key));
    if (!this.scheduled) this.rule.enabled = true;
    this.beta = this.rule.betaIds.map(id => data.betaAccounts.find(a => a.id === id) ?? {id, email: 'Inactive account'});
    this.parent = this.reason = this.email = '';
    this.error.set('');
    this.notice.set('');
    this.draft.set({ feature: key, expectedRevision: data.revision, enabled: this.rule.enabled, reason: '' });
    this.open();
  }

  protected cancelPlan(key: ReleaseFeature) {
    const data = this.data();
    const plan = data?.plans[key];
    if (!plan?.schedule || !data || this.stale || this.busy()) return;
    this.configure = false;
    this.reason = '';
    this.error.set('');
    this.draft.set({ feature: key, expectedRevision: data.revision, enabled: plan.base.enabled, cancelSchedule: true, reason: '' });
    requestAnimationFrame(() => this.review().nativeElement.querySelector('textarea')?.focus());
  }

  protected issue() {
    if (!this.configure) return '';
    if (this.lookup()) return 'Looking up account…';
    if (this.parent) return 'Add the selected dependency or clear it.';
    if (this.email.trim()) return 'Add the account or clear the email field.';
    if (this.rule.audience === 'beta' && !this.beta.length) return 'Add at least one beta account.';
    const percent = this.rule.percentage;
    if (!Number.isInteger(percent) || percent < 1 || percent > 100) return 'Use a whole number from 1 to 100.';
    if (this.scheduled) {
      if (!this.starts) return 'Choose a start time.';
      if (!Number.isFinite(Date.parse(this.starts)) || this.local(new Date(this.starts).toISOString()) !== this.starts || Date.parse(this.starts) <= Date.now())
        return 'Choose a valid future start time.';
      if (this.ends && (!Number.isFinite(Date.parse(this.ends)) || this.local(new Date(this.ends).toISOString()) !== this.ends || Date.parse(this.ends) <= Date.parse(this.starts)))
        return 'Choose an end time after the start.';
    }
    return '';
  }

  protected refresh() {
    if (this.busy()) return;
    this.error.set('');
    this.notice.set('');
    this.busy.set(true);
    this.api.releases().pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
      next: result => this.accept(result),
      error: e => { this.error.set(adminOperationError(e)); this.stale = true; }
    });
  }

  protected edit(feature: ReleaseFeature, undoOf?: number) {
    const data = this.data();
    if (!data || !this.canManage() || this.busy() || this.stale) return;
    this.reason = '';
    this.notice.set('');
    this.error.set('');
    this.configure = false;
    const last = data.history[0];
    const enabled = undoOf && last ? (last.previousEnabled ?? !last.enabled) : data.paused.includes(feature);
    this.draft.set({ feature, expectedRevision: data.revision, enabled, reason: '', undoOf });
    this.open();
  }

  protected close() {
    this.review().nativeElement.close();
    this.draft.set(null);
    this.checking.set(false);
    this.preview.set(null);
    this.configure = false;
    this.error.set(this.stale ? 'Refresh to see the latest release settings.' : '');
  }

  protected save() {
    const draft = this.draft();
    const reason = this.reason.trim();
    if (!draft || !this.canManage() || this.stale || this.busy() || reason.length < 5 || reason.length > 400 || this.issue()) return;
    const input: ReleaseDecision = { ...draft, reason };
    if (this.configure) {
      Object.assign(input, this.rule, { betaIds: this.beta.map(account => account.id) });
      if (this.scheduled) {
        input.startsAt = new Date(this.starts).toISOString();
        if (this.ends) input.endsAt = new Date(this.ends).toISOString();
      }
    }
    this.busy.set(true);
    this.error.set('');
    this.api.changeRelease(input).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
      next: result => {
        this.accept(result);
        this.close();
        this.notice.set(RELEASE_FEATURES[draft.feature][0] + ' updated. Saved as revision ' + result.revision + '.');
      },
      error: e => {
        if ([0, 403, 409].includes(e.status) || e.status >= 500) {
          this.stale = true;
          this.close();
          this.error.set('Refresh the release list to verify the current settings before making another change.');
        } else this.error.set(adminOperationError(e));
      }
    });
  }
}
