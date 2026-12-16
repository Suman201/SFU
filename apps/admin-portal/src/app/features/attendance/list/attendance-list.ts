import { FilterPopover } from '../../../../../../frontend/src/app/shared/workspace/filter-popover';
import { DateTimePicker } from '../../../../../../frontend/src/app/shared/date-time-picker/date-time-picker';
import { TableScroll } from '../../../../../../frontend/src/app/shared/table-scroll/table-scroll';
import { AdminRecordPicker } from '../../../shared/admin-record-picker';
import { AuthService } from '../../../core/services/auth.service';
import { DatePipe, PercentPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type {
  AdminAttendanceQuery,
  AdminAttendanceSourceFilter,
  AdminAttendanceStatusFilter,
  AdminAttendanceSessionStudentRow,
  AdminAttendanceSessionRow,
  AdminAttendanceStudentRow,
  AdminAttendanceSummary,
  AdminAttendanceTrendPoint,
  AdminClassSessionStatus
} from '@native-sfu/contracts';
import { finalize, forkJoin } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { AdminLookupService } from '../../../core/services/admin-lookup.service';
import {
  buildActiveFilterChips,
  countNonDefaultFilters,
  type ActiveFilterChip
} from '../../../shared/filter-chips';

type SessionStatusFilter = AdminClassSessionStatus | 'all';
type AttendanceTab = 'sessions' | 'students';

@Component({
  selector: 'sfu-admin-attendance-list',
  standalone: true,
  imports: [FilterPopover, DateTimePicker, TableScroll, AdminRecordPicker, DatePipe, PercentPipe, ReactiveFormsModule, RouterLink],
  templateUrl: './attendance-list.html',
  styleUrl: './attendance-list.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class AttendanceList implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApiService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly lookup = inject(AdminLookupService);

  protected readonly sessionRows = signal<AdminAttendanceSessionRow[]>([]);
  protected readonly studentRows = signal<AdminAttendanceStudentRow[]>([]);
  protected readonly trends = signal<AdminAttendanceTrendPoint[]>([]);
  protected readonly summary = signal<AdminAttendanceSummary | null>(null);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly error = signal('');
  protected readonly detailError = signal('');
  protected readonly activeTab = signal<AttendanceTab>('sessions');
  protected readonly page = signal(1);
  protected readonly limit = signal(25);
  protected readonly sessionsTotal = signal(0);
  protected readonly studentsTotal = signal(0);
  protected readonly selectedSession = signal<AdminAttendanceSessionRow | null>(null);
  protected readonly selectedSessionStudents = signal<AdminAttendanceSessionStudentRow[]>([]);

  protected readonly filters = this.formBuilder.nonNullable.group({
    status: ['all' as SessionStatusFilter],
    attendanceStatus: ['all' as AdminAttendanceStatusFilter],
    source: ['all' as AdminAttendanceSourceFilter],
    courseId: [''],
    batchId: [''],
    teacherId: [''],
    studentId: [''],
    dateFrom: [''],
    dateTo: ['']
  });

  ngOnInit(): void {
    this.readQueryParams();

    this.load(this.page());
  }

  protected applyFilters(): void {
    void this.updateQueryAndLoad(1);
  }

  protected resetFilters(): void {
    this.filters.reset({
      status: 'all',
      attendanceStatus: 'all',
      source: 'all',
      courseId: '',
      batchId: '',
      teacherId: '',
      studentId: '',
      dateFrom: '',
      dateTo: ''
    });
    void this.updateQueryAndLoad(1);
  }

  protected activeChips(): ActiveFilterChip[] {
    return buildActiveFilterChips(this.filters.getRawValue(), [
      { key: 'status', label: 'Session status', defaultValue: 'all' },
      { key: 'attendanceStatus', label: 'Attendance', defaultValue: 'all' },
      { key: 'source', label: 'Source', defaultValue: 'all' },
      { key: 'dateFrom', label: 'From' },
      { key: 'dateTo', label: 'To' },
      { key: 'courseId', label: 'Course' },
      { key: 'batchId', label: 'Batch' },
      { key: 'teacherId', label: 'Teacher' },
      { key: 'studentId', label: 'Student' }
    ]);
  }

  protected advancedFilterCount(): number {
    return countNonDefaultFilters(this.filters.getRawValue(), [
      'courseId',
      'batchId',
      'teacherId',
      'studentId'
    ]);
  }

  protected clearFilter(key: string): void {
    const defaults: Record<string, string> = {
      status: 'all',
      attendanceStatus: 'all',
      source: 'all',
      courseId: '',
      batchId: '',
      teacherId: '',
      studentId: '',
      dateFrom: '',
      dateTo: ''
    };
    if (key in defaults) {
      this.filters.patchValue({ [key]: defaults[key] });
      void this.updateQueryAndLoad(1);
    }
  }

  protected selectTab(tab: AttendanceTab): void {
    if (this.activeTab() === tab) {
      return;
    }
    this.activeTab.set(tab);
    void this.updateQueryAndLoad(1);
  }

  protected nextPage(): void {
    if (this.page() * this.limit() < this.activeTotal()) {
      void this.updateQueryAndLoad(this.page() + 1);
    }
  }

  protected previousPage(): void {
    if (this.page() > 1) {
      void this.updateQueryAndLoad(this.page() - 1);
    }
  }

  protected activeTotal(): number {
    return this.activeTab() === 'sessions' ? this.sessionsTotal() : this.studentsTotal();
  }

  protected activeCount(): number {
    return this.activeTab() === 'sessions' ? this.sessionRows().length : this.studentRows().length;
  }

  protected averageAttendance(): number {
    return (this.summary()?.averageAttendanceRate ?? 0) / 100;
  }

  protected sourceCoverageLabel(): string {
    const summary = this.summary();
    if (!summary || !summary.totalSessions) {
      return 'None';
    }
    if (summary.snapshottedSessions > 0 && summary.inferredSessions > 0) {
      return 'Mixed';
    }
    if (summary.snapshottedSessions > 0) {
      return 'Snapshot';
    }
    return summary.inferredSessions > 0 ? 'Inferred' : 'None';
  }

  protected attendancePercent(value: number): number {
    return value / 100;
  }

  protected duration(seconds?: number): string {
    if (!seconds) {
      return '0m';
    }
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  }

  protected statusClass(status: AdminClassSessionStatus): string {
    return `status-${status}`;
  }

  protected initials(value?: string): string {
    return (value || 'NA')
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0))
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  protected trackBySession(_index: number, row: AdminAttendanceSessionRow): string {
    return row.sessionId;
  }

  protected trackByStudent(_index: number, row: AdminAttendanceStudentRow): string {
    return `${row.batchId}:${row.studentId}`;
  }

  protected exportCsv(): void {
    if (this.exporting()) {
      return;
    }
    this.error.set('');
    this.exporting.set(true);
    this.api
      .exportAttendanceCsv(this.toQuery(this.page()))
      .pipe(finalize(() => this.exporting.set(false)))
      .subscribe({
        next: (blob) => this.saveBlob(blob, 'attendance-analytics.csv'),
        error: (error: unknown) => this.error.set(this.api.apiErrorMessage(error))
      });
  }

  protected openSessionStudents(row: AdminAttendanceSessionRow): void {
    this.selectedSession.set(row);
    this.selectedSessionStudents.set([]);
    this.detailError.set('');
    this.detailLoading.set(true);
    this.api
      .getAttendanceSessionStudents(row.sessionId)
      .pipe(finalize(() => this.detailLoading.set(false)))
      .subscribe({
        next: (response) => {
          this.selectedSession.set(response.session);
          this.selectedSessionStudents.set(response.items);
        },
        error: (error: unknown) => this.detailError.set(this.api.apiErrorMessage(error))
      });
  }

  protected closeSessionStudents(): void {
    this.selectedSession.set(null);
    this.selectedSessionStudents.set([]);
    this.detailError.set('');
  }

  protected sourceClass(source: string): string {
    return source === 'snapshot' ? 'source-snapshot' : 'source-inferred';
  }

  protected attendanceStatusClass(status: string): string {
    return status === 'present' ? 'attendance-present' : 'attendance-absent';
  }

  protected trackBySessionStudent(_index: number, row: AdminAttendanceSessionStudentRow): string {
    return row.studentId;
  }

  private load(page = this.page()): void {
    this.loading.set(true);
    this.error.set('');
    const query = this.toQuery(page);
    const aggregateQuery = this.toAggregateQuery();
    forkJoin({
      summary: this.api.getAttendanceSummary(aggregateQuery),
      trends: this.api.getAttendanceTrends(aggregateQuery),
      sessions: this.api.listAttendanceSessions(query),
      students: this.api.listAttendanceStudents(query)
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ summary, trends, sessions, students }) => {
          this.summary.set(summary);
          this.trends.set(trends.items);
          this.sessionRows.set(sessions.items);
          this.studentRows.set(students.items);
          this.sessionsTotal.set(sessions.total);
          this.studentsTotal.set(students.total);
          this.page.set(this.activeTab() === 'sessions' ? sessions.page : students.page);
          this.limit.set(this.activeTab() === 'sessions' ? sessions.limit : students.limit);
        },
        error: (error: unknown) => this.error.set(this.api.apiErrorMessage(error))
      });
  }

  private async updateQueryAndLoad(page: number): Promise<void> {
    await this.router.navigate([], { relativeTo: this.route, queryParams: this.queryParams(page) });
    this.load(page);
  }

  private readQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;
    this.page.set(Number(params.get('page') ?? '1') || 1);
    this.activeTab.set(params.get('tab') === 'students' ? 'students' : 'sessions');
    this.filters.reset({
      status: this.toStatus(params.get('status')),
      attendanceStatus: this.toAttendanceStatus(params.get('attendanceStatus')),
      source: this.toSource(params.get('source')),
      courseId: params.get('courseId') ?? '',
      batchId: params.get('batchId') ?? '',
      teacherId: params.get('teacherId') ?? '',
      studentId: params.get('studentId') ?? '',
      dateFrom: params.get('dateFrom') ?? '',
      dateTo: params.get('dateTo') ?? ''
    });
  }

  private queryParams(page: number): Record<string, string | number> {
    const query = this.toQuery(page);
    return Object.entries({ ...query, tab: this.activeTab() }).reduce<Record<string, string | number>>((params, [key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params[key] = value;
      }
      return params;
    }, {});
  }

  private toQuery(page: number): AdminAttendanceQuery {
    return {
      ...this.toAggregateQuery(),
      page,
      limit: this.limit()
    };
  }

  private toAggregateQuery(): AdminAttendanceQuery {
    const value = this.filters.getRawValue();
    return {
      ...(value.status !== 'all' ? { status: value.status } : {}),
      ...(value.attendanceStatus !== 'all' ? { attendanceStatus: value.attendanceStatus } : {}),
      ...(value.source !== 'all' ? { source: value.source } : {}),
      ...(value.courseId.trim() ? { courseId: value.courseId.trim() } : {}),
      ...(value.batchId.trim() ? { batchId: value.batchId.trim() } : {}),
      ...(value.teacherId.trim() ? { teacherId: value.teacherId.trim() } : {}),
      ...(value.studentId.trim() ? { studentId: value.studentId.trim() } : {}),
      ...(value.dateFrom ? { dateFrom: value.dateFrom } : {}),
      ...(value.dateTo ? { dateTo: value.dateTo } : {})
    };
  }

  private toStatus(value: string | null): SessionStatusFilter {
    return value === 'scheduled' || value === 'live' || value === 'completed' || value === 'cancelled' ? value : 'all';
  }

  private toAttendanceStatus(value: string | null): AdminAttendanceStatusFilter {
    return value === 'present' || value === 'absent' ? value : 'all';
  }

  private toSource(value: string | null): AdminAttendanceSourceFilter {
    return value === 'snapshot' || value === 'inferred' ? value : 'all';
  }

  private saveBlob(blob: Blob, fileName: string): void {
    const safe = fileName.replace(/[^a-z0-9_.-]+/gi, '-').replace(/^-+|-+$/g, '') || 'attendance-analytics.csv';
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safe;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}
