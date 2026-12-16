import { FilterPopover } from '../../shared/workspace/filter-popover';
import { DateTimePicker } from '../../shared/date-time-picker/date-time-picker';
import { displayClassName } from '../../shared/workspace/class-name';
import { UiIcon } from '../../shared/ui-icon/ui-icon';
import { DatePipe, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ClassLibraryArtifactType, ClassLibrarySearchQuery, ClassLibrarySearchResult } from '@native-sfu/contracts';
import { AuthService } from '../../core/services/auth.service';
import { ClassSessionService } from '../class-session/class-session.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import { SearchSelect } from '../../shared/search-select/search-select';
import type { ClassLibraryFilterOptions } from '@native-sfu/contracts';
import { Footer } from '../../shared/footer/footer';
import { Header } from '../../shared/header/header';

@Component({
  selector: 'sfu-class-library',
  standalone: true,
  imports: [FilterPopover, DateTimePicker, UiIcon, DatePipe, Footer, Header, RouterLink, SearchSelect, TitleCasePipe],
  templateUrl: './class-library.html',
  styleUrl: './class-library.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class ClassLibrary implements OnInit {
  protected readonly className = displayClassName;
  private readonly auth = inject(AuthService);
  private readonly classSessions = inject(ClassSessionService);
  private readonly destroyRef = inject(DestroyRef);
  private searchRequest?: Subscription;
  protected readonly filterOptions = signal<ClassLibraryFilterOptions>({ courses: [], batches: [] });
  protected readonly filtersLoading = signal(false);
  protected readonly filterError = signal('');

  protected filterValues() {
    const options = this.filterOptions();
    return {
      Type: this.artifactType() === 'all' ? '' : this.artifactTypes.find(item => item.value === this.artifactType())?.label,
      Course: this.courseId() ? options.courses?.find(item => item.id === this.courseId())?.label ?? 'Selected course' : '',
      Group: this.batchId() ? options.batches?.find(item => item.id === this.batchId())?.label ?? 'Selected group' : '',
      Status: this.statuses().find(item => item.id === this.status())?.label,
      From: this.dateFrom(),
      To: this.dateTo(),
    };
  }

  protected clearChoice(label: string): void {
    if (!label || label === 'Type') this.artifactType.set('all');
    if (!label || label === 'Course') this.courseId.set('');
    if (!label || label === 'Group') this.batchId.set('');
    if (!label || label === 'Status') this.status.set('');
    if (!label || label === 'From') this.dateFrom.set('');
    if (!label || label === 'To') this.dateTo.set('');
    this.submit();
  }

  protected selectType(value: ClassLibraryArtifactType | 'all'): void { this.artifactType.set(value); if(!this.statuses().some(option => option.id === this.status())) this.status.set(''); this.submit(); }
  protected readonly q = signal('');
  protected readonly artifactType = signal<ClassLibraryArtifactType | 'all'>('all');
  protected readonly courseId = signal('');
  protected readonly batchId = signal('');
  protected readonly status = signal('');
  protected readonly dateFrom = signal('');
  protected readonly dateTo = signal('');
  protected readonly page = signal(1);
  protected readonly limit = signal(20);
  protected readonly total = signal(0);
  protected readonly results = signal<ClassLibrarySearchResult[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly artifactTypes: Array<{ value: ClassLibraryArtifactType | 'all'; label: string }> = [
    { value: 'all', label: 'All resources' },
    { value: 'session', label: 'Sessions' },
    { value: 'recording', label: 'Recordings' },
    { value: 'material', label: 'Materials' },
    { value: 'whiteboard', label: 'Whiteboards' },
    { value: 'assignment', label: 'Assignments' },
    { value: 'announcement', label: 'Announcements' },
    { value: 'qna', label: 'Q&A status' }
  ];
  protected readonly statuses = computed(() => {
    const byType: Record<ClassLibraryArtifactType, string[]> = {
      session: ['completed'], recording: ['starting', 'recording', 'stopping', 'stopped', 'failed'],
      material: ['published', 'draft'], whiteboard: ['published', 'draft'],
      assignment: ['published', 'archived'], announcement: ['live', 'post_class'], qna: ['answered', 'unanswered']
    };
    const type = this.artifactType();
    return [...new Set(type === 'all' ? Object.values(byType).flat() : byType[type])].map((id) => ({
      id, label: id === 'post_class' ? 'Post-class' : id.charAt(0).toUpperCase() + id.slice(1)
    }));
  });
  protected readonly role = computed(() => this.auth.role() ?? 'student');
  protected readonly dashboardLink = computed(() => (this.role() === 'teacher' ? '/teacher/dashboard' : '/student/dashboard'));

  ngOnInit(): void {
    this.loadFilterOptions();
    this.search();
  }

  protected loadFilterOptions(): void {
    this.filtersLoading.set(true);
    this.filterError.set('');
    this.classSessions.getClassLibraryFilterOptions(false).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.filtersLoading.set(false))
    ).subscribe({
      next: (options) => this.filterOptions.set({ ...options, batches: options.batches.map(option => ({ ...option, label: displayClassName(option.label) })) }),
      error: () => this.filterError.set('Names could not be loaded. You can retry or search without filters.')
    });
  }

  protected submit(event?: Event): void {
    event?.preventDefault();
    this.page.set(1);
    this.search();
  }

  protected clearFilters(): void {
    this.q.set('');
    this.artifactType.set('all');
    this.courseId.set('');
    this.batchId.set('');
    this.status.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.page.set(1);
    this.search();
  }

  protected nextPage(): void {
    if (this.page() * this.limit() >= this.total()) {
      return;
    }
    this.page.update((page) => page + 1);
    this.search();
  }

  protected previousPage(): void {
    if (this.page() <= 1) {
      return;
    }
    this.page.update((page) => page - 1);
    this.search();
  }

  protected updateText(field: 'q' | 'courseId' | 'batchId' | 'status' | 'dateFrom' | 'dateTo', event: Event): void {
    const value = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement ? event.target.value : '';
    switch (field) {
      case 'q':
        this.q.set(value);
        break;
      case 'courseId':
        this.courseId.set(value);
        break;
      case 'batchId':
        this.batchId.set(value);
        break;
      case 'status':
        this.status.set(value);
        break;
      case 'dateFrom':
        this.dateFrom.set(value);
        break;
      case 'dateTo':
        this.dateTo.set(value);
        break;
    }
  }

  protected updateArtifactType(event: Event): void {
    const value = event.target instanceof HTMLSelectElement ? event.target.value : 'all';
    this.artifactType.set(value as ClassLibraryArtifactType | 'all');
    if (!this.statuses().some((option) => option.id === this.status())) this.status.set('');
  }

  protected typeLabel(type: ClassLibraryArtifactType): string {
    return this.artifactTypes.find((item) => item.value === type)?.label.replace(/s$/, '') ?? type;
  }

  protected resultDate(result: ClassLibrarySearchResult): string {
    return result.completedAt ?? result.updatedAt ?? result.scheduledAt ?? result.createdAt;
  }

  protected hasMore(): boolean {
    return this.page() * this.limit() < this.total();
  }

  protected targetLabel(result: ClassLibrarySearchResult): string {
    if (result.artifactType === 'material') {
      return result.targetUrl?.startsWith('http') ? 'Open link' : 'Open file';
    }
    if (result.artifactType === 'recording' && result.targetUrl) {
      return 'Open recording';
    }
    return 'Open';
  }

  private search(): void {
    this.searchRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.searchRequest = this.classSessions.searchClassLibrary(this.query()).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))
    ).subscribe({
      next: (response) => {
        this.results.set(response.items);
        this.total.set(response.total);
      },
      error: (error) => {
        this.results.set([]);
        this.total.set(0);
        this.error.set(this.classSessions.errorMessage(error));
      }
    });
  }

  private query(): ClassLibrarySearchQuery {
    return {
      q: this.q(),
      artifactType: this.artifactType(),
      courseId: this.courseId(),
      batchId: this.batchId(),
      status: this.status(),
      dateFrom: this.dateFrom(),
      dateTo: this.dateTo(),
      page: this.page(),
      limit: this.limit()
    };
  }
}
