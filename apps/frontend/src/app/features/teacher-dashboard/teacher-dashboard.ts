import { Releases as ReleaseState } from '../../core/services/releases';
import { FilterPopover } from '../../shared/workspace/filter-popover';
import { ActivityChart } from '../../shared/workspace/activity-chart';
import { ScrollReveal } from '../../shared/workspace/scroll-reveal';
import { PriceUnit } from '../../shared/workspace/price-unit';
import { LessonDate } from '../../shared/workspace/lesson-date';
import { DateTimePicker } from '../../shared/date-time-picker/date-time-picker';
import { displayClassName } from '../../shared/workspace/class-name';
import { UiIcon } from '../../shared/ui-icon/ui-icon';
import { TableScroll } from '../../shared/table-scroll/table-scroll';
import { isDialogBackdropClick } from '../../shared/confirm-dialog/dialog-backdrop';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { SearchSelect } from '../../shared/search-select/search-select';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { CURRENCY_DECIMALS, majorToMinor } from '@native-sfu/contracts';
import { AccountApi } from '../../core/services/account-api.service';
import { CurrencyService } from '../../core/services/currency.service';
import { Footer } from '../../shared/footer/footer';
import { Header } from '../../shared/header/header';
import {
  BatchDayOfWeek,
  TeacherDashboardStore,
  type CreateTeacherBatchInput,
  type TeacherBatch,
  type TeacherBatchSchedule,
  type TeacherSession
} from './teacher-dashboard.store';

interface WeekdayOption {
  value: BatchDayOfWeek;
  dayIndex: number;
  label: string;
}

interface BatchFormModel {
  name: string;
  courseName: string;
  courseId: string;
  year: number;
  maxCapacity: number | null;
  feeAmount: number | null;
  schedule: Partial<Record<BatchDayOfWeek, string>>;
}

interface DashboardMetric {
  label: string;
  value: string;
  icon: UiIcon['name'];
}

interface SchedulePreviewItem {
  key: string;
  title: string;
  dateTime: string;
}

interface NextBatchAction {
  batch: TeacherBatch;
  session: TeacherSession | null;
}

@Component({
  selector: 'sfu-teacher-dashboard',
  standalone: true,
  imports: [FilterPopover, ActivityChart, ScrollReveal, PriceUnit, LessonDate, DateTimePicker, UiIcon, TableScroll, Footer, FormsModule, Header, RouterLink, SearchSelect],
  templateUrl: './teacher-dashboard.html',
  styleUrl: './teacher-dashboard.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class TeacherDashboard {
  protected readonly releases = inject(ReleaseState);
  protected readonly className = displayClassName;
  protected readonly money = inject(CurrencyService);
  private readonly account = inject(AccountApi);
  protected readonly pricingCurrency = signal<import('@native-sfu/contracts').CurrencyCode | null>(null);
  protected readonly isBackdropClick = isDialogBackdropClick;
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(ConfirmDialogService);
  protected readonly dashboard = inject(TeacherDashboardStore);

  private readonly createDrawer = viewChild<ElementRef<HTMLDialogElement>>('createDrawer');
  protected readonly formSubmitted = signal(false);
  protected readonly pricingError = signal('');
  protected readonly backendError = signal('');
  protected readonly weekdays: WeekdayOption[] = [
    { value: 'MONDAY', dayIndex: 1, label: 'Monday' },
    { value: 'TUESDAY', dayIndex: 2, label: 'Tuesday' },
    { value: 'WEDNESDAY', dayIndex: 3, label: 'Wednesday' },
    { value: 'THURSDAY', dayIndex: 4, label: 'Thursday' },
    { value: 'FRIDAY', dayIndex: 5, label: 'Friday' },
    { value: 'SATURDAY', dayIndex: 6, label: 'Saturday' },
    { value: 'SUNDAY', dayIndex: 0, label: 'Sunday' }
  ];
  protected readonly batches = this.dashboard.batches;
  protected readonly loading = this.dashboard.loading;
  protected readonly saving = this.dashboard.saving;
  protected readonly sessionActionLoadingId = this.dashboard.sessionActionLoadingId;
  protected readonly todaySessions = this.dashboard.todaySessions;
  protected readonly liveSessions = this.dashboard.liveSessions;
  protected readonly upcomingSessions = this.dashboard.upcomingSessions;
  protected readonly recentRecordings = this.dashboard.recentRecordings;
  protected readonly messageIndicators = this.dashboard.messageIndicators;
  protected readonly nextBatchActions = computed<NextBatchAction[]>(() =>
    this.batches()
      .filter((batch) => batch.status === 'ACTIVE')
      .map((batch) => ({ batch, session: this.nextSession(batch) }))
  );
  protected readonly groupQuery = signal('');
  protected readonly groupStatus = signal('');
  protected readonly visibleBatches = computed(() => {
    const q = this.groupQuery().trim().toLowerCase();
    return this.batches().filter(batch => (!this.groupStatus() || batch.status === this.groupStatus()) && (!q || [batch.name,batch.courseName,batch.cohortCode].join(' ').toLowerCase().includes(q)));
  });
  protected readonly focusSession = computed(() => this.nextBatchActions().flatMap(item => item.session ? [item.session] : []).sort((a,b) => Number(b.status === 'live') - Number(a.status === 'live') || Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))[0] ?? null);
  protected readonly metrics = computed<DashboardMetric[]>(() => [
    { label: 'Live now', value: `${this.liveSessions().length}`, icon: 'video' },
    { label: "Today's sessions", value: `${this.todaySessions().length}`, icon: 'calendar' },
    { label: 'Upcoming class groups', value: `${this.nextBatchActions().filter((item) => item.session?.status === 'scheduled').length}`, icon: 'book' },
    { label: 'Class enrollments', value: `${this.dashboard.totalStudents()}`, icon: 'user' },

  ]);
  protected readonly groupCapacity = computed(() => this.batches()
    .filter(group => group.status === 'ACTIVE' && group.maxCapacity > 0)
    .sort((a, b) => b.enrolledCount / b.maxCapacity - a.enrolledCount / a.maxCapacity)
    .slice(0, 3)
    .map(group => ({ label: this.className(group.name), value: group.enrolledCount, capacity: group.maxCapacity }))
  );
  protected readonly batchHealth = computed(() =>
    this.batches()
      .map((batch) => ({
        batch,
        nextSession: this.nextSession(batch),
        averageAttendance: this.dashboard.averageAttendance(batch),
        fillPercent: batch.capacity ? Math.round((batch.enrolledCount / batch.capacity) * 100) : 0,
        warning:
          batch.enrolledCount === 0
            ? 'No active roster'
            : batch.enrolledCount >= batch.capacity
              ? 'Class group full'
              : this.dashboard.averageAttendance(batch) !== null && (this.dashboard.averageAttendance(batch) ?? 100) < 75
                ? 'Attendance needs review'
                : ''
      }))
      .sort((left, right) => Number(Boolean(right.warning)) - Number(Boolean(left.warning)))
      .slice(0, 6)
  );
  protected readonly batchTimezone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  protected readonly batchModel = signal<BatchFormModel>(this.initialBatchModel());
  protected readonly newCourse = signal(false);
  protected readonly courseOptions = computed(() => {
    const courses = new Map<string, { id: string; label: string }>();
    for (const batch of this.batches()) {
      if (batch.courseId) courses.set(batch.courseId, { id: batch.courseId, label: batch.courseName || `Course for ${batch.name}` });
    }
    return [...courses.values()].map((course) => ({
      ...course,
      label: [...courses.values()].filter((other) => other.label === course.label).length > 1
        ? `${course.label} · ${this.batches().find((batch) => batch.courseId === course.id)?.name}` : course.label
    })).sort((a, b) => a.label.localeCompare(b.label));
  });

  protected selectCourse(id: string): void {
    const batch = this.batches().find((batch) => batch.courseId === id);
    this.batchModel.update((model) => ({ ...model, courseId: id, courseName: batch?.courseName ?? '' }));
    this.newCourse.set(false);
  }

  protected startNewCourse(): void {
    this.selectCourse('');
    this.newCourse.set(true);
  }

  protected readonly selectedSchedule = computed(() => this.scheduleFromModel(this.batchModel()));
  protected readonly schedulePreview = computed(() => this.previewSchedule(this.batchModel()).slice(0, 12));
  protected readonly dateRangeLabel = computed(() => {
    const year = this.batchModel().year;
    return `01 Jan ${year} to 31 Dec ${year}`;
  });
  protected readonly formErrors = computed(() => this.validateForm(this.batchModel()));
  protected readonly formInvalid = computed(() => this.formErrors().length > 0);

  constructor() {
    this.dashboard.loadBatches();
    this.account.pricing().subscribe({
      next: pricing => {
        if (pricing.currencies.includes(pricing.currency)) this.pricingCurrency.set(pricing.currency);
        else this.pricingError.set('Choose an enabled pricing currency in Account settings.');
      },
      error: () => this.pricingError.set('Pricing currency could not be loaded. Reload this page to try again.'),
    });
  }

  protected createBatch(event?: Event): void {
    event?.preventDefault();
    this.formSubmitted.set(true);
    this.backendError.set('');

    if (!this.pricingCurrency() || this.formInvalid()) {
      return;
    }

    const payload = this.normalizedBatchFormValue();
    this.dashboard.createBatch(payload).subscribe({
      next: async (batch) => {
        this.batchModel.set(this.initialBatchModel());
        this.newCourse.set(false);
        this.formSubmitted.set(false);
        this.createDrawer()?.nativeElement.close();
        await this.router.navigate(['/teacher/dashboard/batches', batch.id]);
      },
      error: () => this.backendError.set(this.dashboard.error())
    });
  }

  protected deleteBatch(batch: TeacherBatch): void {
    this.dashboard.deleteBatch(batch.id);
  }

  protected toggleWeekday(day: BatchDayOfWeek, checked: boolean): void {
    this.batchModel.update((model) => {
      const schedule = { ...model.schedule };
      if (checked) {
        schedule[day] = schedule[day] ?? '';
      } else {
        delete schedule[day];
      }
      return { ...model, schedule };
    });
  }

  protected setScheduleTime(day: BatchDayOfWeek, value: string): void {
    this.batchModel.update((model) => ({ ...model, schedule: { ...model.schedule, [day]: value } }));
  }

  protected isWeekdaySelected(day: BatchDayOfWeek): boolean {
    return Object.prototype.hasOwnProperty.call(this.batchModel().schedule, day);
  }

  protected weekdayTime(day: BatchDayOfWeek): string {
    return this.batchModel().schedule[day] ?? '';
  }

  protected updateModel<K extends keyof BatchFormModel>(key: K, value: BatchFormModel[K]): void {
    this.batchModel.update((model) => ({ ...model, [key]: value }));
  }

  protected nextSession(batch: TeacherBatch): TeacherSession | null {
    return this.dashboard.nextSession(batch);
  }

  protected averageAttendanceLabel(batch: TeacherBatch): string {
    const averageAttendance = this.dashboard.averageAttendance(batch);
    return averageAttendance === null ? 'N/A' : `${averageAttendance}%`;
  }

  protected sessionActionLabel(batch: TeacherBatch): string {
    return this.nextSession(batch)?.status === 'live' ? 'Open session' : 'Start session';
  }

  protected priceStep(): number {
    const currency = this.pricingCurrency();
    return currency ? 10 ** -CURRENCY_DECIMALS[currency] : 0.01;
  }

  protected feeLabel(value: import("@native-sfu/contracts").BatchMoneyFields & { feeAmount?: number | null }): string {
    return this.money.batch(value);
  }

  protected nextBatchStatusLabel(item: NextBatchAction): string {
    if (!item.session) {
      return 'No upcoming session';
    }
    return this.sessionStatusLabel(item.session);
  }

  protected nextBatchActionLabel(item: NextBatchAction): string {
    if (!item.session) {
      return 'Open calendar';
    }
    return item.session.status === 'live' ? 'Enter class' : 'Start session';
  }

  protected async runSessionAction(batch: TeacherBatch): Promise<void> {
    const session = this.nextSession(batch);
    if (!session) {
      return;
    }

    if (session.status === 'live') {
      await this.openSession(session);
      return;
    }

    this.startSession(session);
  }

  protected startSession(session: TeacherSession): void {
    this.dashboard.startSession(session).subscribe({
      next: (payload) => {
        void this.router.navigate(['/class-session/teacher'], {
          queryParams: {
            batchId: payload.batchId,
            sessionId: payload.sessionId
          }
        });
      }
    });
  }

  protected enterSession(session: TeacherSession): void {
    void this.openSession(session);
  }

  protected async endSession(session: TeacherSession): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'End class for everyone?',
      message: `${session.title} will be completed now. Students will leave the live classroom and the session cannot be joined again.`,
      confirmLabel: 'End class',
      pendingLabel: 'Ending...',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }
    this.dashboard.completeSession(session).subscribe();
  }

  protected openMessageIndicator(message: { sessionId: string; batchId: string }): void {
    void this.router.navigate(['/class-session/teacher'], {
      queryParams: {
        batchId: message.batchId,
        sessionId: message.sessionId
      }
    });
  }

  protected refreshDashboard(): void {
    this.dashboard.refreshOperations();
  }

  protected sessionStatusLabel(session: TeacherSession): string {
    switch (session.status) {
      case 'live':
        return 'Live';
      case 'completed':
        return 'Completed';
      case 'cancelled':
        return 'Cancelled';
      case 'scheduled':
      default:
        return 'Scheduled';
    }
  }

  protected sessionBatchName(session: TeacherSession): string {
    return displayClassName(this.dashboard.batchForSession(session)?.name ?? 'Class group');
  }

  protected sessionActionDisabled(session: TeacherSession): boolean {
    return this.sessionActionLoadingId() === session.id;
  }

  protected actionState(session: TeacherSession) {
    return this.dashboard.sessionActionState(session);
  }

  private async openSession(session: TeacherSession): Promise<void> {
    await this.router.navigate(['/class-session/teacher'], {
      queryParams: {
        batchId: session.batchId,
        sessionId: session.id
      }
    });
  }

  protected weekdayLabel(value: number | BatchDayOfWeek): string {
    if (typeof value === 'string') {
      return this.weekdays.find((weekday) => weekday.value === value)?.label ?? 'Weekly';
    }
    return this.weekdays.find((weekday) => weekday.dayIndex === value)?.label ?? 'Weekly';
  }

  protected scheduleLabel(batch: TeacherBatch): string {
    return batch.schedule.map((item) => `${this.weekdayLabel(item.dayOfWeek)} ${item.startTime}`).join(', ') + (batch.schedule.length ? ` · Schedule: ${batch.scheduleTimezone ?? 'UTC'}` : '');
  }

  protected formatDateTime(value: string): string {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    }).format(new Date(value));
  }

  protected openCreateDrawer(): void {
    this.backendError.set('');
    const drawer = this.createDrawer()?.nativeElement;
    if (drawer && !drawer.open) drawer.showModal();
  }

  protected closeCreateDrawer(): void {
    if (this.saving()) {
      return;
    }
    this.createDrawer()?.nativeElement.close();
  }

  protected showValidation(): boolean {
    return this.formSubmitted();
  }

  private initialBatchModel(): BatchFormModel {
    const year = new Date().getFullYear();
    return {
      name: '',
      courseName: '',
      courseId: '',
      year,
      maxCapacity: 30,
      feeAmount: 0,
      schedule: {}
    };
  }

  private normalizedBatchFormValue(): CreateTeacherBatchInput {
    const value = this.batchModel();
    return {
      name: value.name.trim(),
      courseId: value.courseId.trim() || undefined,
      courseName: value.courseName.trim() || undefined,
      year: Number(value.year),
      maxCapacity: Number(value.maxCapacity),
      feeAmount: Math.max(0, Number(value.feeAmount ?? 0)),
      feeCurrency: this.pricingCurrency() ?? undefined,
      scheduleTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      schedule: this.scheduleFromModel(value)
    };
  }

  private scheduleFromModel(model: BatchFormModel): TeacherBatchSchedule[] {
    return this.weekdays
      .filter((weekday) => Object.prototype.hasOwnProperty.call(model.schedule, weekday.value))
      .map((weekday) => ({ dayOfWeek: weekday.value, startTime: model.schedule[weekday.value] ?? '' }));
  }

  private previewSchedule(model: BatchFormModel): SchedulePreviewItem[] {
    const year = Number(model.year);
    const schedule = this.scheduleFromModel(model).filter((item) => item.startTime);
    if (!Number.isFinite(year) || year < 2000 || !schedule.length) {
      return [];
    }

    const end = new Date(year, 11, 31, 23, 59, 59);
    const preview = schedule.flatMap((item) => {
      const weekday = this.weekdays.find((weekday) => weekday.value === item.dayOfWeek);
      if (!weekday) {
        return [];
      }
      const [hours = 0, minutes = 0] = item.startTime.split(':').map((part) => Number(part));
      const first = new Date(year, 0, 1, hours, minutes, 0, 0);
      first.setDate(first.getDate() + ((weekday.dayIndex - first.getDay() + 7) % 7));
      const dates: SchedulePreviewItem[] = [];
      for (let cursor = first; cursor <= end && dates.length < 16; cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7, hours, minutes)) {
        dates.push({
          key: `${item.dayOfWeek}-${cursor.toISOString()}`,
          title: weekday.label,
          dateTime: this.formatDateTime(cursor.toISOString())
        });
      }
      return dates;
    });

    return preview.sort((left, right) => new Date(left.key.split('-').slice(1).join('-')).getTime() - new Date(right.key.split('-').slice(1).join('-')).getTime());
  }

  private validateForm(model: BatchFormModel): string[] {
    const errors: string[] = [];
    const schedule = this.scheduleFromModel(model);
    if (!model.name.trim()) errors.push('Class group name is required.');
    if (!model.year || Number(model.year) < 2000) errors.push('Year is required.');
    if (!model.maxCapacity || Number(model.maxCapacity) <= 0) errors.push('Max capacity must be greater than 0.');
    if (model.feeAmount === null || Number(model.feeAmount) < 0) errors.push('Fee must be zero or greater.');
    const currency = this.pricingCurrency();
    try { if (currency) majorToMinor(model.feeAmount ?? 0, currency); } catch (error) { errors.push(error instanceof Error ? error.message : 'Invalid price.'); }
    if (!schedule.length) errors.push('Select at least one weekday.');
    if (schedule.some((item) => !item.startTime)) errors.push('Every selected weekday must have a start time.');
    return errors;
  }
}
