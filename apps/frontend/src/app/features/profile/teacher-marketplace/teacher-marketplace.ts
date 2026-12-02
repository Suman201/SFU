import { UiIcon } from '../../../shared/ui-icon/ui-icon';
import {
  teachingCategoryIds,
  teachingCategoryPath,
} from '@native-sfu/contracts';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type {
  TeachingCatalogSnapshot,
  CmsPage,
  PublicTeacherListItem,
  PublicTeacherListQuery,
} from '@native-sfu/contracts';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import { BookingsApi } from '../../../core/services/bookings-api.service';
import { TeacherCard } from '../../../shared/teacher-card/teacher-card';
import type { TeacherBookingPreview } from '@native-sfu/contracts';
import { CmsService } from '../../../core/services/cms.service';
import { ProfileService } from '../../../core/services/profile.service';
import { Footer } from '../../../shared/footer/footer';
import { Header } from '../../../shared/header/header';

interface MarketplaceFilters {
  categoryId: string;
  subjectId: string;
  levelId: string;
  languageId: string;
  q: string;
  skill: string;
  subject: string;
  language: string;
  availability: string;
}

const EMPTY_FILTERS: MarketplaceFilters = {
  categoryId: '',
  subjectId: '',
  levelId: '',
  languageId: '',
  q: '',
  skill: '',
  subject: '',
  language: '',
  availability: '',
};

@Component({
  selector: 'sfu-teacher-marketplace',
  standalone: true,
  imports: [UiIcon, TeacherCard, Footer, Header, RouterLink],
  templateUrl: './teacher-marketplace.html',
  styleUrl: './teacher-marketplace.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class TeacherMarketplace implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private requestId = 0;
  private previewRequest?: Subscription;
  private readonly bookings = inject(BookingsApi);
  protected readonly previews = signal<Record<string, TeacherBookingPreview>>(
    {},
  );
  protected readonly filtersOpen = signal(false);
  private appliedFilters: MarketplaceFilters = { ...EMPTY_FILTERS };
  protected readonly hasFilters = computed(() =>
    Object.values(this.filters()).some((value) => value.trim()),
  );
  protected closeFilters(toggle: HTMLButtonElement): void {
    if (this.filtersOpen()) {
      this.filtersOpen.set(false);
      toggle.focus();
    }
  }
  private readonly profiles = inject(ProfileService);
  private readonly cms = inject(CmsService);

  protected readonly catalog = signal<TeachingCatalogSnapshot>({
    categories: [],
    subjects: [],
    curricula: [],
  });
  protected readonly catalogueSubjects = computed(() =>
    this.catalog().subjects.filter(
      (s) =>
        !this.filters().categoryId ||
        teachingCategoryIds(
          this.catalog().categories,
          this.filters().categoryId,
        ).includes(s.parentId!),
    ),
  );
  protected categoryName(id: string) {
    return teachingCategoryPath(this.catalog().categories, id)
      .map((c) => c.name)
      .join(' › ');
  }
  protected subjectNames(teacher: PublicTeacherListItem) {
    const subjects = (teacher.teacherSubjectIds ?? [])
      .map((id) => this.catalog().subjects.find((s) => s.id === id)?.name)
      .filter((name): name is string => Boolean(name));
    const areaNames = (teacher.teachingAreas ?? []).flatMap((a) =>
      a.categoryId && !a.subjectIds.length
        ? [this.categoryName(a.categoryId)]
        : a.otherSubjects,
    );
    return [...new Set([...subjects, ...areaNames])];
  }
  protected readonly filters = signal<MarketplaceFilters>({ ...EMPTY_FILTERS });
  protected readonly cmsIntro = signal<CmsPage | null>(null);
  protected readonly teachers = signal<PublicTeacherListItem[]>([]);
  protected readonly featuredCount = computed(
    () =>
      this.teachers().filter(
        (teacher) => teacher.promotionPlacement === 'marketplace_featured',
      ).length,
  );
  protected readonly loading = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly error = signal('');
  protected readonly page = signal(1);
  protected readonly total = signal(0);
  protected readonly totalPages = signal(0);
  protected readonly hasMore = computed(() => this.page() < this.totalPages());

  ngOnInit(): void {
    this.profiles
      .teachingCatalog()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (c) => this.catalog.set(c), error: () => undefined });
    this.cms
      .getPublishedPage('teacher-marketplace', 'en', true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => this.cmsIntro.set(page),
        error: () => this.cmsIntro.set(null),
      });
    this.destroyRef.onDestroy(() => {
      this.request?.unsubscribe();
      this.previewRequest?.unsubscribe();
    });
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const filters = { ...EMPTY_FILTERS };
        for (const key of Object.keys(filters) as Array<
          keyof MarketplaceFilters
        >)
          filters[key] = (params.get(key) ?? '').slice(0, 160);
        if (
          !['', 'open', 'morning', 'evening', 'weekend'].includes(
            filters.availability,
          )
        )
          filters.availability = '';
        this.filters.set(filters);
        this.appliedFilters = { ...filters };
        this.loadTeachers(1);
      });
  }

  protected updateFilter<K extends keyof MarketplaceFilters>(
    key: K,
    value: MarketplaceFilters[K],
  ): void {
    this.filters.update((filters) => ({
      ...filters,
      [key]: value,
      ...(key === 'categoryId' ? { subjectId: '' } : {}),
    }));
  }

  protected applyFilters(event?: Event): void {
    event?.preventDefault();
    const filters = Object.fromEntries(
      Object.entries(this.filters()).map(([key, value]) => [key, value.trim()]),
    );
    void this.router
      .navigate(['/teachers'], {
        queryParams: Object.fromEntries(
          Object.entries(filters).filter(([, value]) => value),
        ),
      })
      .then((navigated) => {
        if (!navigated) {
          this.appliedFilters = { ...this.filters() };
          this.loadTeachers(1);
        }
      });
  }

  protected resetFilters(): void {
    this.filters.set({ ...EMPTY_FILTERS });
    this.applyFilters();
  }
  protected retry(): void {
    this.loadTeachers(1);
  }

  protected loadMore(): void {
    if (this.loadingMore() || !this.hasMore()) {
      return;
    }
    this.loadTeachers(this.page() + 1);
  }

  protected inputValue(event: Event): string {
    return event.target instanceof HTMLInputElement ? event.target.value : '';
  }

  protected selectValue(event: Event): string {
    return event.target instanceof HTMLSelectElement ? event.target.value : '';
  }

  protected marketplaceTitle(): string {
    return this.cmsIntro()?.title || 'Find a teacher';
  }

  protected marketplaceSummary(): string {
    return (
      this.cmsIntro()?.summary ||
      'Search by subject, language or availability. View a teacher’s profile to see their experience and classes.'
    );
  }

  private loadTeachers(page: number): void {
    const requestId = ++this.requestId;
    this.request?.unsubscribe();
    this.previewRequest?.unsubscribe();
    const append = page > 1;
    this.loading.set(!append);
    this.loadingMore.set(append);
    this.error.set('');
    if (!append) this.previews.set({});
    this.request = this.profiles
      .listPublicTeachers(this.query(page), true)
      .pipe(
        finalize(() => {
          if (requestId === this.requestId) {
            this.loading.set(false);
            this.loadingMore.set(false);
          }
        }),
      )
      .subscribe({
        next: (response) => {
          if (requestId !== this.requestId) return;
          this.page.set(response.page);
          this.total.set(response.total);
          this.totalPages.set(response.totalPages);
          this.teachers.set(
            append
              ? [...this.teachers(), ...response.teachers]
              : response.teachers,
          );
          if (response.teachers.length)
            this.previewRequest = this.bookings
              .previews(response.teachers.map((teacher) => teacher.teacherId))
              .subscribe({
                next: (rows) => {
                  if (requestId === this.requestId)
                    this.previews.update((current) => ({
                      ...(append ? current : {}),
                      ...Object.fromEntries(
                        rows.map((row) => [row.teacherId, row]),
                      ),
                    }));
                },
                error: () => undefined,
              });
        },
        error: () =>
          this.error.set(
            'We couldn’t load teachers right now. Please try again.',
          ),
      });
  }

  private query(page: number): PublicTeacherListQuery {
    const filters = this.appliedFilters;
    return {
      categoryId: filters.categoryId || undefined,
      subjectId: filters.subjectId || undefined,
      levelId: filters.levelId || undefined,
      languageId: filters.languageId || undefined,
      q: filters.q.trim() || undefined,
      skill: filters.skill.trim() || undefined,
      subject: filters.subject.trim() || undefined,
      language: filters.language.trim() || undefined,
      availability: filters.availability || undefined,
      page,
      limit: 12,
    };
  }
}
