import { guideLabel, guideKeys } from '../../content/public-urls';
import { PublicPageMetadata } from '../../content/public-page-metadata';
import { UiIcon } from '../../../shared/ui-icon/ui-icon';
import {
  teachingCategoryIds,
  teachingCategoryPath,
} from '@native-sfu/contracts';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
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
import { SearchSelect } from '../../../shared/search-select/search-select';
import type { TeacherBookingPreview } from '@native-sfu/contracts';
import { CmsService } from '../../../core/services/cms.service';
import { ProfileService } from '../../../core/services/profile.service';
import { Footer } from '../../../shared/footer/footer';
import { Header } from '../../../shared/header/header';

interface MarketplaceFilters {
  guide: string;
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
  guide: '',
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
  providers: [PublicPageMetadata],
  selector: 'sfu-teacher-marketplace',
  standalone: true,
  imports: [UiIcon, TeacherCard, SearchSelect, Footer, Header, RouterLink],
  templateUrl: './teacher-marketplace.html',
  styleUrl: './teacher-marketplace.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class TeacherMarketplace implements OnInit {
  private readonly metadata = inject(PublicPageMetadata);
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
  protected readonly appliedFilters = signal<MarketplaceFilters>({ ...EMPTY_FILTERS });
  protected readonly draftFilters = signal<MarketplaceFilters>({ ...EMPTY_FILTERS });
  private readonly filterToggle = viewChild.required<ElementRef<HTMLButtonElement>>('filterToggle');
  private readonly filterPanel = viewChild.required<ElementRef<HTMLFormElement>>('filterPanel');
  protected readonly availabilityOptions = [
    { value: '', label: 'Any time' },
    { value: 'open', label: 'Open classes' },
    { value: 'morning', label: 'Morning' },
    { value: 'evening', label: 'Evening' },
    { value: 'weekend', label: 'Weekend' },
  ];
  protected readonly hasFilters = computed(() =>
    Object.values(this.appliedFilters()).some((value) => value.trim()),
  );
  protected readonly activeFilters = computed(() => {
    const filters = this.appliedFilters();
    const catalog = this.catalog();
    const labels: Record<keyof MarketplaceFilters, string> = {
      guide: guideLabel(filters.guide),
      q: 'Search: ' + filters.q,
      languageId: catalog.languages?.find(item => item.id === filters.languageId)?.name || filters.languageId,
      categoryId: this.categoryName(filters.categoryId),
      subjectId: catalog.subjects.find(item => item.id === filters.subjectId)?.name || filters.subjectId,
      levelId: catalog.levels?.find(item => item.id === filters.levelId)?.name || filters.levelId,
      availability: this.availabilityOptions.find(item => item.value === filters.availability)?.label || filters.availability,
      skill: 'Skill: ' + filters.skill,
      subject: filters.subject,
      language: filters.language,
    };
    return (Object.keys(filters) as Array<keyof MarketplaceFilters>).filter(key => filters[key]).map(key => ({ key, label: labels[key] }));
  });
  protected readonly advancedFilterCount = computed(() => this.activeFilters().filter(item => item.key !== 'q' && item.key !== 'languageId').length);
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
        !this.draftFilters().categoryId ||
        teachingCategoryIds(
          this.catalog().categories,
          this.draftFilters().categoryId,
        ).includes(s.parentId!),
    ),
  );
  protected readonly categoryOptions = computed(() => this.catalog().categories.map(item => ({ id: item.id, label: this.categoryName(item.id) })));
  protected readonly subjectOptions = computed(() => this.catalogueSubjects().map(item => ({ id: item.id, label: item.name })));
  protected readonly languageOptions = computed(() => (this.catalog().languages ?? []).map(item => ({ id: item.id, label: item.name })));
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

  constructor() {
    afterNextRender(() => {
      const view = this.filterPanel().nativeElement.ownerDocument.defaultView;
      if (!view) return;
      const reposition = () => { if (this.filtersOpen()) this.positionFilters(); };
      const onScroll = (event: Event) => {
        if (this.filtersOpen() && !this.filterPanel().nativeElement.contains(event.target as Node)) this.positionFilters();
      };
      view.addEventListener('resize', reposition);
      view.visualViewport?.addEventListener('resize', reposition);
      view.document.addEventListener('scroll', onScroll, true);
      this.destroyRef.onDestroy(() => {
        view.removeEventListener('resize', reposition);
        view.visualViewport?.removeEventListener('resize', reposition);
        view.document.removeEventListener('scroll', onScroll, true);
      });
    });
  }

  protected beforeFilterToggle(event: Event): void {
    if (event.target !== this.filterPanel().nativeElement) return;
    const opening = (event as ToggleEvent).newState === 'open';
    this.filtersOpen.set(opening);
    if (opening) {
      this.draftFilters.set({ ...this.filters() });
      this.positionFilters();
    }
  }

  protected afterFilterToggle(event: Event): void {
    if (event.target !== this.filterPanel().nativeElement) return;
    const panel = this.filterPanel().nativeElement;
    if ((event as ToggleEvent).newState === 'open' && !panel.contains(panel.ownerDocument.activeElement)) panel.focus({ preventScroll: true });
  }

  protected closeFilters(restoreFocus = true): void {
    this.filterPanel().nativeElement.hidePopover();
    this.filtersOpen.set(false);
    if (restoreFocus) this.filterToggle().nativeElement.focus({ preventScroll: true });
  }

  protected escapeFilters(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.closeFilters();
  }

  protected filterFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.filterPanel().nativeElement.contains(next) && next !== this.filterToggle().nativeElement) this.closeFilters(false);
  }

  protected updateDraftFilter<K extends keyof MarketplaceFilters>(key: K, value: MarketplaceFilters[K]): void {
    this.draftFilters.update(filters => ({ ...filters, [key]: value, ...(key === 'categoryId' ? { subjectId: '' } : {}) }));
  }

  protected clearDraftFilters(): void {
    this.draftFilters.set({ ...EMPTY_FILTERS });
  }

  protected applyDraftFilters(event: Event): void {
    this.filters.set({ ...this.draftFilters(), q: this.filters().q, languageId: this.filters().languageId });
    this.applyFilters(event);
    this.closeFilters();
  }

  protected removeFilter(key: keyof MarketplaceFilters): void {
    this.filters.set({ ...this.appliedFilters(), [key]: '', ...(key === 'categoryId' ? { subjectId: '' } : {}) });
    this.applyFilters();
  }

  private positionFilters(): void {
    const view = this.filterPanel().nativeElement.ownerDocument.defaultView;
    if (!view) return;
    const bounds = this.filterToggle().nativeElement.getBoundingClientRect();
    const width = view.visualViewport?.width ?? view.innerWidth;
    const height = view.visualViewport?.height ?? view.innerHeight;
    const offsetTop = view.visualViewport?.offsetTop ?? 0;
    const offsetLeft = view.visualViewport?.offsetLeft ?? 0;
    const panelWidth = Math.min(420, width - 24);
    const below = height + offsetTop - bounds.bottom - 20;
    const panelHeight = Math.min(620, height - 24);
    const top = width <= 600
      ? Math.max(offsetTop + 12, Math.min(bounds.bottom + 8, offsetTop + height - panelHeight - 12))
      : below >= Math.min(320, panelHeight) ? bounds.bottom + 8 : Math.max(offsetTop + 12, bounds.top - panelHeight - 8);
    Object.assign(this.filterPanel().nativeElement.style, {
      width: `${panelWidth}px`,
      maxHeight: `${Math.min(panelHeight, offsetTop + height - top - 12)}px`,
      top: `${top}px`,
      left: `${Math.max(offsetLeft + 12, Math.min(bounds.right - panelWidth, offsetLeft + width - panelWidth - 12))}px`,
    });
  }

  private updateMetadata(page?: CmsPage) {
    this.metadata.set(page?.seo?.metaTitle || 'Find an online teacher',
      page?.seo?.metaDescription || page?.summary ||
        'Compare online teachers by subject, language, teaching experience and availability. View profiles, lesson prices and upcoming classes.',
      '/teachers', page?.seo?.canonicalUrl);
  }

  ngOnInit(): void {
    this.updateMetadata();
    this.profiles
      .teachingCatalog()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (c) => this.catalog.set(c), error: () => undefined });
    this.cms
      .getPublishedPage('teacher-marketplace', 'en', true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => { this.cmsIntro.set(page); this.updateMetadata(page); },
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
        if (!guideKeys.some(key => key === filters.guide)) filters.guide = '';
        this.filters.set(filters);
        this.appliedFilters.set({ ...filters });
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
          this.appliedFilters.set({ ...this.filters() });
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

  protected marketplaceTitle(): string {
    return this.cmsIntro()?.title || 'Find a teacher';
  }

  protected marketplaceSummary(): string {
    return (
      this.cmsIntro()?.summary ||
      'Compare subjects, teaching styles and available lessons.'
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
          if (!append) this.previews.set({});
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
    const filters = this.appliedFilters();
    return {
      guide: filters.guide || undefined,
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
