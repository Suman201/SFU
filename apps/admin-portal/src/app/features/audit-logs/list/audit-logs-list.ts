import { FilterPopover } from '../../../../../../frontend/src/app/shared/workspace/filter-popover';
import { DateTimePicker } from '../../../../../../frontend/src/app/shared/date-time-picker/date-time-picker';
import { TableScroll } from '../../../../../../frontend/src/app/shared/table-scroll/table-scroll';
import { AdminRecordPicker } from '../../../shared/admin-record-picker';
import { AdminLookupService } from '../../../core/services/admin-lookup.service';
import { AuthService } from '../../../core/services/auth.service';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { AdminAuditLogListItem, AdminAuditLogQuery, AdminAuditLogStatus } from '@native-sfu/contracts';
import { finalize } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { AdminIcon } from '../../../shared/admin-icon';
import {
  buildActiveFilterChips,
  countNonDefaultFilters,
  type ActiveFilterChip
} from '../../../shared/filter-chips';

type AuditStatusFilter = AdminAuditLogStatus | 'all';

@Component({
  selector: 'sfu-admin-audit-logs-list',
  standalone: true,
  imports: [FilterPopover, DateTimePicker, TableScroll, AdminRecordPicker, DatePipe, ReactiveFormsModule, RouterLink, AdminIcon],
  templateUrl: './audit-logs-list.html',
  styleUrl: './audit-logs-list.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class AuditLogsList implements OnInit {
  protected readonly lookup = inject(AdminLookupService);
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApiService);
  private readonly formBuilder = inject(FormBuilder);

  protected readonly rows = signal<AdminAuditLogListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly page = signal(1);
  protected readonly limit = signal(25);
  protected readonly total = signal(0);

  protected readonly filters = this.formBuilder.nonNullable.group({
    status: ['all' as AuditStatusFilter],
    actorRole: ['all'],
    search: [''],
    actorId: [''],
    action: [''],
    resourceType: [''],
    resourceId: [''],
    dateFrom: [''],
    dateTo: ['']
  });

  ngOnInit(): void {
    this.load();
  }

  protected applyFilters(): void {
    this.load(1);
  }

  protected resetFilters(): void {
    this.filters.reset({
      status: 'all',
      actorRole: 'all',
      search: '',
      actorId: '',
      action: '',
      resourceType: '',
      resourceId: '',
      dateFrom: '',
      dateTo: ''
    });
    this.load(1);
  }

  protected activeChips(): ActiveFilterChip[] {
    return buildActiveFilterChips(this.filters.getRawValue(), [
      { key: 'search', label: 'Search' },
      { key: 'status', label: 'Status', defaultValue: 'all' },
      { key: 'actorRole', label: 'Role', defaultValue: 'all' },
      { key: 'action', label: 'Action' },
      { key: 'actorId', label: 'Actor' },
      { key: 'resourceType', label: 'Resource type' },
      { key: 'resourceId', label: 'Resource' },
      { key: 'dateFrom', label: 'From' },
      { key: 'dateTo', label: 'To' }
    ]);
  }

  protected advancedFilterCount(): number {
    return countNonDefaultFilters(this.filters.getRawValue(), [
      'action',
      'actorId',
      'resourceType',
      'resourceId',
      'dateFrom',
      'dateTo'
    ]);
  }

  protected clearFilter(key: string): void {
    const defaults: Record<string, string> = {
      status: 'all',
      actorRole: 'all',
      search: '',
      actorId: '',
      action: '',
      resourceType: '',
      resourceId: '',
      dateFrom: '',
      dateTo: ''
    };
    if (key in defaults) {
      this.filters.patchValue({ [key]: defaults[key] });
      this.load(1);
    }
  }

  protected nextPage(): void {
    if (this.page() * this.limit() < this.total()) {
      this.load(this.page() + 1);
    }
  }

  protected previousPage(): void {
    if (this.page() > 1) {
      this.load(this.page() - 1);
    }
  }

  protected actor(row: AdminAuditLogListItem): string {
    return row.actorName || row.actorEmail || row.actorId || 'System';
  }

  protected statusClass(status: AdminAuditLogStatus): string {
    return `status-${status}`;
  }

  protected resourceLink(row: AdminAuditLogListItem): string | null {
    return auditResourceLink(row.resourceType ?? row.targetType, row.resourceId ?? row.targetId);
  }

  protected trackByAuditLog(_index: number, row: AdminAuditLogListItem): string {
    return row.id;
  }

  private load(page = this.page()): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listAuditLogs(this.toQuery(page))
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => {
          this.rows.set(response.items);
          this.page.set(response.page);
          this.limit.set(response.limit);
          this.total.set(response.total);
        },
        error: (error: unknown) => this.error.set(this.api.apiErrorMessage(error))
      });
  }

  private toQuery(page: number): AdminAuditLogQuery {
    const value = this.filters.getRawValue();
    return {
      page,
      limit: this.limit(),
      ...(value.status !== 'all' ? { status: value.status } : {}),
      ...(value.actorRole !== 'all' ? { actorRole: value.actorRole } : {}),
      ...(value.search.trim() ? { search: value.search.trim() } : {}),
      ...(value.actorId.trim() ? { actorId: value.actorId.trim() } : {}),
      ...(value.action.trim() ? { action: value.action.trim() } : {}),
      ...(value.resourceType.trim() ? { resourceType: value.resourceType.trim() } : {}),
      ...(value.resourceId.trim() ? { resourceId: value.resourceId.trim() } : {}),
      ...(value.dateFrom ? { dateFrom: new Date(value.dateFrom).toISOString() } : {}),
      ...(value.dateTo ? { dateTo: new Date(value.dateTo).toISOString() } : {})
    };
  }
}

function auditResourceLink(type: string | undefined, id: string | undefined): string | null {
  if (!type || !id) {
    return null;
  }
  switch (type.replace(/[-_]/g, '').toLowerCase()) {
    case 'classsession':
    case 'session':
      return `/class-sessions/${encodeURIComponent(id)}`;
    case 'recording':
      return `/recordings/${encodeURIComponent(id)}`;
    case 'user':
      return `/users/${encodeURIComponent(id)}`;
    case 'batch':
      return `/batches/${encodeURIComponent(id)}`;
    case 'course':
      return `/courses/${encodeURIComponent(id)}`;
    case 'enrollment':
      return `/enrollments/${encodeURIComponent(id)}`;
    case 'supportrequest':
    case 'support':
      return `/support?search=${encodeURIComponent(id)}`;
    case 'teacherpromotion':
    case 'promotion':
      return `/teacher-promotions?search=${encodeURIComponent(id)}`;
    default:
      return null;
  }
}
