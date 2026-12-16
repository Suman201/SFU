import { FilterPopover } from '../../../../../../frontend/src/app/shared/workspace/filter-popover';
import { AdminFormFeedback, manageInlineEditorFocus } from '../../../shared/admin-form-feedback';
import { TableScroll } from '../../../../../../frontend/src/app/shared/table-scroll/table-scroll';
import { AdminRecordPicker } from '../../../shared/admin-record-picker';
import { AuthService } from '../../../core/services/auth.service';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type {
  AdminEnrollmentListItem,
  AdminEnrollmentListQuery,
  AdminEnrollmentStatus,
  AdminEnrollmentSummary
} from '@native-sfu/contracts';
import { finalize } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { AdminLookupService } from '../../../core/services/admin-lookup.service';
import { AdminIcon } from '../../../shared/admin-icon';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import {
  buildActiveFilterChips,
  countNonDefaultFilters,
  type ActiveFilterChip
} from '../../../shared/filter-chips';

type EnrollmentStatusFilter = AdminEnrollmentStatus | 'all';

@Component({
  selector: 'sfu-admin-enrollments-list',
  standalone: true,
  imports: [FilterPopover, AdminFormFeedback, TableScroll, AdminRecordPicker, DatePipe, ReactiveFormsModule, RouterLink, AdminIcon],
  templateUrl: './enrollments-list.html',
  styleUrl: './enrollments-list.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class EnrollmentsList implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApiService);
  private readonly formBuilder = inject(FormBuilder);
  protected readonly lookup = inject(AdminLookupService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  protected readonly rows = signal<AdminEnrollmentListItem[]>([]);
  protected readonly summary = signal<AdminEnrollmentSummary | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly pendingEnrollmentId = signal<string | null>(null);
  protected readonly error = signal('');
  protected readonly success = signal('');
  protected readonly page = signal(1);
  protected readonly limit = signal(25);
  protected readonly total = signal(0);
  protected readonly showCreate = signal(false);

  protected readonly filters = this.formBuilder.nonNullable.group({
    status: ['all' as EnrollmentStatusFilter],
    search: [''],
    courseId: [''],
    batchId: [''],
    studentId: ['']
  });

  protected readonly createForm = this.formBuilder.nonNullable.group({
    studentId: ['', [Validators.required, Validators.maxLength(120)]],
    batchId: ['', [Validators.required, Validators.maxLength(120)]],
    status: ['active' as AdminEnrollmentStatus]
  });

  constructor() { manageInlineEditorFocus(this.showCreate); }

  ngOnInit(): void {


    this.load();
  }

  protected applyFilters(): void {
    this.load(1);
  }

  protected resetFilters(): void {
    this.filters.reset({
      status: 'all',
      search: '',
      courseId: '',
      batchId: '',
      studentId: ''
    });
    this.load(1);
  }

  protected activeChips(): ActiveFilterChip[] {
    return buildActiveFilterChips(this.filters.getRawValue(), [
      { key: 'search', label: 'Search' },
      { key: 'status', label: 'Status', defaultValue: 'all' },
      { key: 'studentId', label: 'Student' },
      { key: 'courseId', label: 'Course' },
      { key: 'batchId', label: 'Batch' }
    ]);
  }

  protected advancedFilterCount(): number {
    return countNonDefaultFilters(this.filters.getRawValue(), ['studentId', 'courseId', 'batchId']);
  }

  protected clearFilter(key: string): void {
    const defaults: Record<string, string> = {
      status: 'all',
      search: '',
      courseId: '',
      batchId: '',
      studentId: ''
    };
    if (key in defaults) {
      this.filters.patchValue({ [key]: defaults[key] });
      this.load(1);
    }
  }

  protected toggleCreate(): void {
    if (!this.auth.can('admin:teaching:write')) return;
    this.showCreate.update((value) => !value);
    this.error.set('');
    this.success.set('');
  }

  protected createEnrollment(): void {
    if (!this.auth.can('admin:teaching:write')) return;
    this.createForm.markAllAsTouched();
    if (this.createForm.invalid || this.saving()) {
      return;
    }
    const value = this.createForm.getRawValue();
    this.saving.set(true);
    this.error.set('');
    this.success.set('');
    this.api
      .createEnrollment({
        studentId: value.studentId.trim(),
        batchId: value.batchId.trim(),
        status: value.status
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (enrollment) => {
          this.success.set(`Enrollment created for ${enrollment.studentName}.`);
          this.createForm.reset({ studentId: '', batchId: '', status: 'active' });
          this.showCreate.set(false);
          this.load(1);
        },
        error: (error: unknown) => this.error.set(this.api.apiErrorMessage(error))
      });
  }

  protected async transition(row: AdminEnrollmentListItem, action: 'cancel' | 'suspend' | 'reactivate' | 'complete'): Promise<void> {
    if (!this.auth.can('admin:teaching:write')) return;
    if (this.pendingEnrollmentId()) {
      return;
    }
    if (action === 'cancel' || action === 'suspend') {
      const confirmed = await this.confirmDialog.confirm({
        title: action === 'suspend' ? `Suspend ${row.studentName}?` : `Cancel ${row.studentName}'s enrollment?`,
        message: this.confirmMessage(row, action),
        confirmLabel: action === 'suspend' ? 'Suspend' : 'Cancel enrollment',
        pendingLabel: 'Updating...',
        variant: action === 'suspend' ? 'warning' : 'danger'
      });
      if (!confirmed) {
        return;
      }
    }
    this.pendingEnrollmentId.set(row.id);
    this.error.set('');
    this.success.set('');
    this.api
      .transitionEnrollment(row.id, action)
      .pipe(finalize(() => this.pendingEnrollmentId.set(null)))
      .subscribe({
        next: (updated) => {
          this.success.set(`${updated.studentName} is now ${updated.status}.`);
          this.load();
        },
        error: (error: unknown) => this.error.set(this.api.apiErrorMessage(error))
      });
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

  protected initials(row: AdminEnrollmentListItem): string {
    return row.studentName
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  protected statusClass(status: AdminEnrollmentStatus): string {
    return `status-${status}`;
  }

  protected trackByEnrollment(_index: number, row: AdminEnrollmentListItem): string {
    return row.id;
  }

  private load(page = this.page()): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listEnrollments(this.toQuery(page))
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => {
          this.rows.set(response.items);
          this.summary.set(response.summary);
          this.page.set(response.page);
          this.limit.set(response.limit);
          this.total.set(response.total);
        },
        error: (error: unknown) => this.error.set(this.api.apiErrorMessage(error))
      });
  }

  private toQuery(page: number): AdminEnrollmentListQuery {
    const value = this.filters.getRawValue();
    return {
      page,
      limit: this.limit(),
      ...(value.status !== 'all' ? { status: value.status } : {}),
      ...(value.search.trim() ? { search: value.search.trim() } : {}),
      ...(value.courseId.trim() ? { courseId: value.courseId.trim() } : {}),
      ...(value.batchId.trim() ? { batchId: value.batchId.trim() } : {}),
      ...(value.studentId.trim() ? { studentId: value.studentId.trim() } : {})
    };
  }

  private confirmMessage(row: AdminEnrollmentListItem, action: 'cancel' | 'suspend' | 'reactivate' | 'complete'): string {
    if (action === 'suspend') {
      return `Suspend ${row.studentName}? They will lose class-session access until reactivated.`;
    }
    if (action === 'cancel') {
      return `Cancel ${row.studentName}'s enrollment? They will no longer be able to access this batch.`;
    }
    return `Update ${row.studentName}'s enrollment?`;
  }
}
