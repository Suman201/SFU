import { FilterPopover } from '../../../../../../frontend/src/app/shared/workspace/filter-popover';
import { TableScroll } from '../../../../../../frontend/src/app/shared/table-scroll/table-scroll';
import { AuthService } from '../../../core/services/auth.service';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type {
  AdminUserListItem,
  AdminUserListQuery,
  AdminUserRole,
  AdminUserSort,
  AdminUserStatus,
  AdminUserSummary
} from '@native-sfu/contracts';
import { finalize } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { AdminIcon } from '../../../shared/admin-icon';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import {
  buildActiveFilterChips,
  countNonDefaultFilters,
  type ActiveFilterChip
} from '../../../shared/filter-chips';

type UserRoleFilter = AdminUserRole | 'all';
type UserStatusFilter = AdminUserStatus | 'all';

@Component({
  selector: 'sfu-admin-users-list',
  standalone: true,
  imports: [FilterPopover, TableScroll, DatePipe, ReactiveFormsModule, RouterLink, AdminIcon],
  templateUrl: './users-list.html',
  styleUrl: './users-list.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class UsersList implements OnInit, OnDestroy {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApiService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(ConfirmDialogService);

  protected readonly rows = signal<AdminUserListItem[]>([]);
  protected readonly summary = signal<AdminUserSummary | null>(null);
  protected readonly loading = signal(false);
  protected readonly pendingUserId = signal<string | null>(null);
  protected readonly error = signal('');
  protected readonly success = signal('');
  protected readonly page = signal(1);
  protected readonly limit = signal(25);
  protected readonly total = signal(0);

  protected readonly filters = this.formBuilder.nonNullable.group({
    role: ['all' as UserRoleFilter],
    status: ['all' as UserStatusFilter],
    search: [''],
    sort: ['created_desc' as AdminUserSort],
    limit: [25]
  });

  private loadToken = 0;

  ngOnInit(): void {
    this.readQueryParams();
    this.load(this.page());
  }

  protected applyFilters(): void {
    void this.updateQueryAndLoad(1);
  }

  protected resetFilters(): void {
    this.filters.reset({
      role: 'all',
      status: 'all',
      search: '',
      sort: 'created_desc',
      limit: 25
    });
    void this.updateQueryAndLoad(1);
  }

  protected activeChips(): ActiveFilterChip[] {
    return buildActiveFilterChips(this.filters.getRawValue(), [
      { key: 'search', label: 'Search' },
      { key: 'role', label: 'Role', defaultValue: 'all', formatValue: (v) => String(v).replace('_', ' ') },
      { key: 'status', label: 'Status', defaultValue: 'all' },
      { key: 'sort', label: 'Sort', defaultValue: 'created_desc', formatValue: (v) => String(v).replace('_', ' ') },
      { key: 'limit', label: 'Page size', defaultValue: 25 }
    ]);
  }

  protected advancedFilterCount(): number {
    return countNonDefaultFilters(this.filters.getRawValue(), ['sort', 'limit'], {
      sort: 'created_desc',
      limit: 25
    });
  }

  protected clearFilter(key: string): void {
    const defaults: Record<string, unknown> = {
      role: 'all',
      status: 'all',
      search: '',
      sort: 'created_desc',
      limit: 25
    };
    if (key in defaults) {
      this.filters.patchValue({ [key]: defaults[key] });
      void this.updateQueryAndLoad(1);
    }
  }

  private openActions?: { panel: HTMLElement; listeners: AbortController };

  ngOnDestroy(): void {
    this.openActions?.listeners.abort();
  }

  protected positionActions(event: Event, trigger: HTMLButtonElement, panel: HTMLElement): void {
    if ((event as ToggleEvent).newState !== 'open') {
      if (this.openActions?.panel === panel) {
        this.openActions.listeners.abort();
        this.openActions = undefined;
      }
      return;
    }
    const view = trigger.ownerDocument.defaultView;
    if (!view) return;
    this.openActions?.listeners.abort();
    const listeners = new AbortController();
    this.openActions = { panel, listeners };
    const place = () => {
      const bounds = trigger.getBoundingClientRect();
      const width = Math.min(152, view.innerWidth - 16);
      const height = panel.offsetHeight || 52;
      const top = bounds.bottom + height + 12 <= view.innerHeight ? bounds.bottom + 4 : bounds.top - height - 4;
      panel.style.width = width + 'px';
      panel.style.left = Math.max(8, Math.min(bounds.right - width, view.innerWidth - width - 8)) + 'px';
      panel.style.top = Math.max(8, Math.min(top, view.innerHeight - height - 8)) + 'px';
    };
    place();
    view.addEventListener('resize', place, { signal: listeners.signal });
    trigger.ownerDocument.addEventListener('scroll', place, { capture: true, passive: true, signal: listeners.signal });
  }

  protected activate(row: AdminUserListItem): void {
    if (!this.auth.can('admin:users:write')) return;
    this.runAction(row, 'activate');
  }

  protected async deactivate(row: AdminUserListItem): Promise<void> {
    if (!this.auth.can('admin:users:write')) return;
    const confirmed = await this.confirmDialog.confirm({
      title: `Deactivate ${row.name}?`,
      message: 'They will be signed out and blocked from logging in until reactivated.',
      confirmLabel: 'Deactivate',
      pendingLabel: 'Deactivating...',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }
    this.runAction(row, 'deactivate');
  }

  protected nextPage(): void {
    if (this.page() * this.limit() < this.total()) {
      void this.updateQueryAndLoad(this.page() + 1);
    }
  }

  protected previousPage(): void {
    if (this.page() > 1) {
      void this.updateQueryAndLoad(this.page() - 1);
    }
  }

  protected initials(row: AdminUserListItem): string {
    return (row.name || row.email)
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  protected roleLabel(role: AdminUserRole): string {
    return role.replace('_', ' ');
  }

  protected statusClass(status: AdminUserStatus): string {
    return `status-${status}`;
  }

  protected roleClass(role: AdminUserRole): string {
    return `role-${role}`;
  }

  protected trackByUser(_index: number, row: AdminUserListItem): string {
    return row.id;
  }

  private runAction(row: AdminUserListItem, action: 'activate' | 'deactivate'): void {
    if (this.pendingUserId()) {
      return;
    }
    this.pendingUserId.set(row.id);
    this.error.set('');
    this.success.set('');
    const request = action === 'activate' ? this.api.activateUser(row.id) : this.api.deactivateUser(row.id);
    request.pipe(finalize(() => this.pendingUserId.set(null))).subscribe({
      next: (response) => {
        this.success.set(`${response.user.name} ${response.action}.`);
        this.load();
      },
      error: (error: unknown) => this.error.set(this.api.apiErrorMessage(error))
    });
  }

  private load(page = this.page()): void {
    this.openActions?.panel.hidePopover();
    const token = ++this.loadToken;
    this.loading.set(true);
    this.error.set('');
    this.api
      .listUsers(this.toQuery(page))
      .pipe(finalize(() => token === this.loadToken && this.loading.set(false)))
      .subscribe({
        next: (response) => {
          if (token !== this.loadToken) {
            return;
          }
          this.rows.set(response.items);
          this.summary.set(response.summary);
          this.page.set(response.page);
          this.limit.set(response.limit);
          this.total.set(response.total);
        },
        error: (error: unknown) => {
          if (token === this.loadToken) {
            this.error.set(this.api.apiErrorMessage(error));
          }
        }
      });
  }

  private async updateQueryAndLoad(page: number): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: this.queryParams(page)
    });
    this.load(page);
  }

  private readQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;
    const page = Number(params.get('page') ?? '1');
    const limit = Number(params.get('limit') ?? '25');
    this.page.set(Number.isFinite(page) && page > 0 ? Math.floor(page) : 1);
    this.limit.set(Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 25);
    this.filters.reset({
      role: this.toRoleFilter(params.get('role')),
      status: this.toStatusFilter(params.get('status')),
      search: params.get('search') ?? '',
      sort: this.toSort(params.get('sort')),
      limit: this.limit()
    });
  }

  private queryParams(page: number): Record<string, string | number> {
    const query = this.toQuery(page);
    return Object.entries(query).reduce<Record<string, string | number>>((params, [key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params[key] = value;
      }
      return params;
    }, {});
  }

  private toQuery(page: number): AdminUserListQuery {
    const value = this.filters.getRawValue();
    return {
      page,
      limit: Number(value.limit) || this.limit(),
      sort: value.sort,
      ...(value.role !== 'all' ? { role: value.role } : {}),
      ...(value.status !== 'all' ? { status: value.status } : {}),
      ...(value.search.trim() ? { search: value.search.trim() } : {})
    };
  }

  private toRoleFilter(value: string | null): UserRoleFilter {
    return value === 'teacher' || value === 'student' || value === 'admin' || value === 'super_admin' ? value : 'all';
  }

  private toStatusFilter(value: string | null): UserStatusFilter {
    return value === 'active' || value === 'inactive' || value === 'suspended' || value === 'invited' ? value : 'all';
  }

  private toSort(value: string | null): AdminUserSort {
    if (value === 'created_asc' || value === 'name_asc' || value === 'email_asc' || value === 'last_login_desc') {
      return value;
    }
    return 'created_desc';
  }
}
