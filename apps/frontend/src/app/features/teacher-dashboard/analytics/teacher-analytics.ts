import { FilterPopover } from '../../../shared/workspace/filter-popover';
import { ScrollReveal } from '../../../shared/workspace/scroll-reveal';
import { DateTimePicker } from '../../../shared/date-time-picker/date-time-picker';
import { TableScroll } from '../../../shared/table-scroll/table-scroll';
import { displayClassName } from '../../../shared/workspace/class-name';
import { DatePipe, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type {
  TeacherAnalyticsBatchSummary,
  TeacherAnalyticsQuery,
  TeacherAnalyticsResponse,
  TeacherAnalyticsRiskIndicator
} from '@native-sfu/contracts';
import { ClassSessionService } from '../../class-session/class-session.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import { SearchSelect } from '../../../shared/search-select/search-select';
import type { ClassLibraryFilterOptions } from '@native-sfu/contracts';
import { Footer } from '../../../shared/footer/footer';
import { Header } from '../../../shared/header/header';

interface AnalyticsMetric {
  label: string;
  value: string;
  tone: 'green' | 'rose' | 'coral' | 'amber';
}

@Component({
  selector: 'sfu-teacher-analytics',
  standalone: true,
  imports: [FilterPopover, ScrollReveal, DateTimePicker, TableScroll, DatePipe, Footer, Header, RouterLink, SearchSelect, TitleCasePipe],
  templateUrl: './teacher-analytics.html',
  styleUrl: './teacher-analytics.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class TeacherAnalytics implements OnInit {
  protected readonly className = displayClassName;
  private readonly classSessions = inject(ClassSessionService);
  private readonly destroyRef = inject(DestroyRef);
  private searchRequest?: Subscription;
  protected readonly filterOptions = signal<ClassLibraryFilterOptions>({ courses: [], batches: [] });
  protected readonly filtersLoading = signal(false);
  protected readonly filterError = signal('');
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly batchId = signal('');
  protected readonly courseId = signal('');
  protected readonly studentId = signal('');
  protected readonly dateFrom = signal('');
  protected readonly dateTo = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly analytics = signal<TeacherAnalyticsResponse | null>(null);

  protected readonly metrics = computed<AnalyticsMetric[]>(() => {
    const summary = this.analytics()?.summary;
    if (!summary) return [];
    return [
      { label: 'Attendance rate', value: `${summary.attendanceRate}%`, tone: summary.attendanceRate >= 75 ? 'green' : 'amber' },
      { label: 'Missed classes', value: `${summary.missedClasses}`, tone: summary.missedClasses ? 'amber' : 'green' },
      { label: 'Risk students', value: `${summary.riskStudents}`, tone: summary.riskStudents ? 'rose' : 'green' },
      { label: 'Assignments missing', value: `${summary.assignmentsMissing}`, tone: summary.assignmentsMissing ? 'coral' : 'green' },
      { label: 'Questions asked', value: `${summary.questionsAsked}`, tone: 'coral' },
      { label: 'Weak signals', value: `${summary.weakTopicSignals}`, tone: summary.weakTopicSignals ? 'amber' : 'green' },
      { label: 'Material downloads', value: `${summary.materialDownloads}`, tone: 'green' }
    ];
  });

  protected readonly batches = computed(() => this.analytics()?.batches ?? []);
  protected readonly risks = computed(() => this.analytics()?.risks ?? []);
  protected readonly weakSignals = computed(() => this.analytics()?.weakTopicSignals ?? []);
  protected readonly availabilityNotes = computed(() => {
    const availability = this.analytics()?.availability;
    if (!availability) return [];
    return Object.entries(availability)
      .filter(([, value]) => value.reason)
      .map(([key, value]) => ({ key, ...value }));
  });

  ngOnInit(): void {
    this.loadFilterOptions();
    const params = this.route.snapshot.queryParamMap;
    this.batchId.set(params.get('batchId') ?? '');
    this.courseId.set(params.get('courseId') ?? '');
    this.studentId.set(params.get('studentId') ?? '');
    this.dateFrom.set(params.get('dateFrom') ?? '');
    this.dateTo.set(params.get('dateTo') ?? '');
    this.load();
  }

  protected loadFilterOptions(): void {
    this.filtersLoading.set(true);
    this.filterError.set('');
    this.classSessions.getClassLibraryFilterOptions(true).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.filtersLoading.set(false))
    ).subscribe({
      next: (options) => this.filterOptions.set(options),
      error: () => this.filterError.set('Names could not be loaded. You can retry or search without filters.')
    });
  }

  protected submit(event?: Event): void {
    event?.preventDefault();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: this.query(),
      queryParamsHandling: ''
    });
    this.load();
  }

  protected extraFilters() {
    const choices = this.filterOptions();
    return {
      Course: this.courseId() ? choices.courses?.find(item => item.id === this.courseId())?.label ?? 'Selected course' : '',
      Student: this.studentId() ? choices.students?.find(item => item.id === this.studentId())?.label ?? 'Selected student' : '',
      From: this.dateFrom(),
      To: this.dateTo(),
    };
  }

  protected removeExtra(label: string): void {
    if (!label || label === 'Course') this.courseId.set('');
    if (!label || label === 'Student') this.studentId.set('');
    if (!label || label === 'From') this.dateFrom.set('');
    if (!label || label === 'To') this.dateTo.set('');
    this.submit();
  }

  protected clearFilters(): void {
    this.batchId.set('');
    this.courseId.set('');
    this.studentId.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
    this.load();
  }

  protected updateText(field: 'batchId' | 'courseId' | 'studentId' | 'dateFrom' | 'dateTo', event: Event): void {
    const value = event.target instanceof HTMLInputElement ? event.target.value : '';
    if (field === 'batchId') this.batchId.set(value);
    if (field === 'courseId') this.courseId.set(value);
    if (field === 'studentId') this.studentId.set(value);
    if (field === 'dateFrom') this.dateFrom.set(value);
    if (field === 'dateTo') this.dateTo.set(value);
  }

  protected attendanceLabel(batch: TeacherAnalyticsBatchSummary): string {
    return batch.attendance.enrolledSlots ? `${batch.attendance.attendanceRate}%` : 'N/A';
  }

  protected riskTone(risk: TeacherAnalyticsRiskIndicator): string {
    return risk.riskLevel === 'high' ? 'high' : 'medium';
  }

  protected signalTone(severity: string): string {
    if (severity === 'needs_attention') return 'danger';
    if (severity === 'watch') return 'warning';
    return 'info';
  }

  protected sourceSessionLink(batch: TeacherAnalyticsBatchSummary): unknown[] {
    return ['/teacher/dashboard/batches', batch.batchId];
  }

  protected sourceSessionQuery(batch: TeacherAnalyticsBatchSummary): Record<string, string> {
    const sessionId = batch.sourceSessionIds[0];
    return sessionId ? { reportSessionId: sessionId } : {};
  }

  private load(): void {
    this.searchRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.searchRequest = this.classSessions.getTeacherAnalytics(this.query()).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))
    ).subscribe({
      next: (response) => this.analytics.set(response),
      error: (error) => {
        this.analytics.set(null);
        this.error.set(this.classSessions.errorMessage(error));
      }
    });
  }

  private query(): TeacherAnalyticsQuery {
    return {
      batchId: this.batchId(),
      courseId: this.courseId(),
      studentId: this.studentId(),
      dateFrom: this.dateFrom(),
      dateTo: this.dateTo()
    };
  }
}
