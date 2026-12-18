import { Releases as ReleaseState } from '../../../core/services/releases';
import { ActivityChart } from '../../../shared/workspace/activity-chart';
import { ScrollReveal } from '../../../shared/workspace/scroll-reveal';
import { LessonDate } from '../../../shared/workspace/lesson-date';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { displayClassName } from '../../../shared/workspace/class-name';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { UiIcon } from '../../../shared/ui-icon/ui-icon';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Assignment, AssignmentSubmission } from '@native-sfu/contracts';
import {
  ClassSessionService,
  type ClassroomPayload,
} from '../../class-session/class-session.service';
import { Footer } from '../../../shared/footer/footer';
import { Header } from '../../../shared/header/header';
import { CurrencyService } from '../../../core/services/currency.service';
import {
  StudentEnrollmentStore,
  type StudentBatch,
} from '../student-enrollment.store';

@Component({
  selector: 'sfu-student-dashboard',
  standalone: true,
  imports: [ActivityChart, ScrollReveal, LessonDate, UiIcon, Footer, Header, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class StudentDashboard implements OnInit {
  protected readonly releases = inject(ReleaseState);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly classSessions = inject(ClassSessionService);
  protected readonly enrollment = inject(StudentEnrollmentStore);
  protected readonly enrolledBatches = this.enrollment.enrolledBatches;
  protected readonly activeEnrolledBatches = computed(() =>
    this.enrolledBatches().filter((batch) => this.isActiveEnrollment(batch)),
  );
  protected readonly firstLesson = computed(() => this.enrollment.enrolledBatchesLoaded() && !this.enrollment.loadingEnrolledBatches() && !this.enrollment.enrolledBatchesError() && this.enrolledBatches().length === 0);
  protected readonly nextLesson = computed(
    () =>
      this.activeEnrolledBatches()
        .map((batch) => ({ batch, session: this.currentSessions()[batch.id] }))
        .filter(
          (item) =>
            item.session && ['live', 'scheduled'].includes(item.session.status),
        )
        .sort(
          (a, b) =>
            Number(b.session!.status === 'live') -
              Number(a.session!.status === 'live') ||
            Date.parse(a.session!.scheduledAt) -
              Date.parse(b.session!.scheduledAt),
        )[0] ?? null,
  );
  protected readonly totalWeeks = computed(() =>
    this.enrolledBatches().reduce(
      (total, batch) => total + batch.totalWeeks,
      0,
    ),
  );
  protected readonly classOpenLoadingId = signal<string | null>(null);
  protected readonly classOpenError = signal('');
  protected readonly currentSessions = signal<
    Record<string, ClassroomPayload | null>
  >({});
  protected readonly lessonWeek = computed(() => {
    const upcoming = this.activeEnrolledBatches().map(group => this.currentSessions()[group.id])
      .filter(session => session && (session.status === 'scheduled' || session.status === 'live'))
      .map(session => new Date(session!.scheduledAt).toDateString());
    const today = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      return {
        label: date.toLocaleDateString('en', { weekday: 'short' }),
        detail: date.toDateString(),
        value: upcoming.filter(day => day === date.toDateString()).length,
      };
    });
  });
  protected readonly currentSessionErrors = signal<Record<string, string>>({});
  protected readonly currentSessionLoadingIds = signal<Set<string>>(new Set());
  protected readonly assignments = signal<
    Array<Assignment & { submission?: AssignmentSubmission }>
  >([]);
  protected readonly scheduleUnavailable = computed(
    () => Object.keys(this.currentSessionErrors()).length > 0,
  );
  protected readonly assignmentsLoading = signal(false);
  protected readonly assignmentsError = signal('');

  private readonly loadedCurrentSessionBatchIds = new Set<string>();

  constructor() {
    effect(() => {
      const activeBatchIds = new Set(
        this.activeEnrolledBatches().map((batch) => batch.id),
      );
      this.currentSessions.update((sessions) =>
        this.onlyActiveKeys(sessions, activeBatchIds),
      );
      this.currentSessionErrors.update((errors) =>
        this.onlyActiveKeys(errors, activeBatchIds),
      );

      for (const batch of this.activeEnrolledBatches()) {
        if (
          !this.loadedCurrentSessionBatchIds.has(batch.id) &&
          !this.currentSessionLoadingIds().has(batch.id)
        ) {
          this.loadCurrentSession(batch.id);
        }
      }
    });
  }

  ngOnInit(): void {
    this.enrollment.loadEnrolledBatches();
    this.loadAssignments();
  }

  protected async leave(batch: StudentBatch): Promise<void> {
    if(batch.paymentOrderId){this.enrollment.leave(batch.id);return;}
    if (
      await this.confirm.confirm({
        title: 'Leave this class group?',
        message:
          'You will lose access to this class group. Review any payment or cancellation details in My bookings before continuing.',
        confirmLabel: 'Leave class',
        variant: 'warning',
      })
    )
      this.enrollment.leave(batch.id);
  }

  protected async openClass(batch: StudentBatch): Promise<void> {
    this.classOpenLoadingId.set(batch.id);
    this.classOpenError.set('');
    this.classSessions
      .getCurrentForBatch(batch.id, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async (payload) => {
          if (!payload.canJoin || payload.status !== 'live') {
            this.classOpenError.set(
              'Waiting for the teacher to start this class.',
            );
            this.classOpenLoadingId.set(null);
            return;
          }
          await this.router.navigate(['/class-session/student'], {
            queryParams: {
              batchId: payload.batchId,
              sessionId: payload.sessionId,
            },
          });
          this.classOpenLoadingId.set(null);
        },
        error: (error) => {
          this.classOpenError.set(this.classSessions.errorMessage(error));
          this.classOpenLoadingId.set(null);
        },
      });
  }

  protected formatStart(value: string): string {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(value));
  }

  protected currentSession(batch: StudentBatch): ClassroomPayload | null {
    return this.currentSessions()[batch.id] ?? null;
  }

  protected currentSessionError(batch: StudentBatch): string {
    return this.currentSessionErrors()[batch.id] ?? '';
  }

  protected currentSessionLoading(batch: StudentBatch): boolean {
    return this.currentSessionLoadingIds().has(batch.id);
  }

  protected retrySession(batch: StudentBatch): void {
    this.loadCurrentSession(batch.id);
  }

  protected sessionStatusLabel(batch: StudentBatch): string {
    if (this.currentSessionLoading(batch)) {
      return 'Checking';
    }
    if (this.currentSessionError(batch)) {
      return 'Unavailable';
    }
    const session = this.currentSession(batch);
    if (!session) {
      return 'No upcoming session';
    }
    if (session.status === 'live') {
      return 'Live now';
    }
    if (session.status === 'scheduled') {
      return 'Waiting for teacher';
    }
    return session.status[0]!.toUpperCase() + session.status.slice(1);
  }

  protected sessionTimeLabel(batch: StudentBatch): string {
    const session = this.currentSession(batch);
    return session
      ? this.formatStart(session.scheduledAt)
      : 'No scheduled time';
  }

  protected canJoinBatch(batch: StudentBatch): boolean {
    const session = this.currentSession(batch);
    return Boolean(session?.canJoin && session.status === 'live');
  }

  protected isActiveEnrollment(batch: StudentBatch): boolean {
    return !batch.enrollmentStatus || batch.enrollmentStatus === 'active';
  }

  protected assignmentStatus(
    assignment: Assignment & { submission?: AssignmentSubmission },
  ): string {
    const status = assignment.submission?.status ?? 'assigned';
    return (
      (
        {
          assigned: 'To do',
          viewed: 'In progress',
          submitted: 'Submitted',
          returned: 'Needs changes',
          completed: 'Completed',
          reviewed: 'Reviewed',
        } as Record<string, string>
      )[status] ??
      status.replace(/_/g, ' ').replace(/^./, (value) => value.toUpperCase())
    );
  }

  protected assignmentDueLabel(assignment: Assignment): string {
    return assignment.dueAt
      ? this.formatStart(assignment.dueAt)
      : 'No due date';
  }

  protected assignmentBatchLabel(assignment: Assignment): string {
    return (
      (assignment.batchName ? displayClassName(assignment.batchName) : '') ||
      this.enrolledBatches().find((batch) => batch.id === assignment.batchId)
        ?.title ||
      'Batch'
    );
  }

  protected readonly money = inject(CurrencyService);

  protected feeLabel(
    value: import('@native-sfu/contracts').BatchMoneyFields & {
      feeAmount?: number | null;
    },
  ): string {
    return this.money.batch(value);
  }

  protected dueAssignments(): Array<
    Assignment & { submission?: AssignmentSubmission }
  > {
    return this.assignments()
      .filter(
        (assignment) =>
          !['completed', 'reviewed'].includes(
            assignment.submission?.status ?? '',
          ),
      )
      .sort(
        (a, b) =>
          (a.dueAt ? Date.parse(a.dueAt) : Infinity) -
          (b.dueAt ? Date.parse(b.dueAt) : Infinity),
      );
  }

  private loadCurrentSession(batchId: string): void {
    this.currentSessionLoadingIds.update((ids) => new Set(ids).add(batchId));
    this.classSessions
      .getCurrentForBatch(batchId, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (payload) => {
          this.loadedCurrentSessionBatchIds.add(batchId);
          this.currentSessions.update((sessions) => ({
            ...sessions,
            [batchId]: payload,
          }));
          this.currentSessionErrors.update((errors) => {
            const { [batchId]: _removed, ...rest } = errors;
            return rest;
          });
        },
        error: (error) => {
          this.loadedCurrentSessionBatchIds.add(batchId);
          this.currentSessions.update((sessions) => ({
            ...sessions,
            [batchId]: null,
          }));
          const message = this.classSessions.errorMessage(error);
          if (message !== 'Class session not found.') {
            this.currentSessionErrors.update((errors) => ({
              ...errors,
              [batchId]: message,
            }));
          }
          this.clearCurrentSessionLoading(batchId);
        },
        complete: () => this.clearCurrentSessionLoading(batchId),
      });
  }

  protected loadAssignments(): void {
    this.assignmentsLoading.set(true);
    this.assignmentsError.set('');
    this.classSessions
      .listStudentAssignments({quiet:true})
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.assignmentsLoading.set(false)),
      )
      .subscribe({
        next: (response) => this.assignments.set(response.items),
        error: (error) =>
          this.assignmentsError.set(this.classSessions.errorMessage(error)),
        complete: () => this.assignmentsLoading.set(false),
      });
  }

  private onlyActiveKeys<T>(
    values: Record<string, T>,
    activeIds: Set<string>,
  ): Record<string, T> {
    return Object.fromEntries(
      Object.entries(values).filter(([key]) => activeIds.has(key)),
    );
  }

  private clearCurrentSessionLoading(batchId: string): void {
    this.currentSessionLoadingIds.update((ids) => {
      const next = new Set(ids);
      next.delete(batchId);
      return next;
    });
  }
}
