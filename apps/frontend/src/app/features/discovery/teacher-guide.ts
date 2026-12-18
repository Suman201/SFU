import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { PublicTeacherListItem, TeacherBookingPreview } from '@native-sfu/contracts';
import { EMPTY, Subject, catchError, combineLatest, startWith, switchMap, tap } from 'rxjs';
import { ProfileService } from '../../core/services/profile.service';
import { BookingsApi } from '../../core/services/bookings-api.service';
import { Header } from '../../shared/header/header';
import { Footer } from '../../shared/footer/footer';
import { TeacherCard } from '../../shared/teacher-card/teacher-card';
import { UiIcon } from '../../shared/ui-icon/ui-icon';
import { PublicPageMetadata } from '../content/public-page-metadata';
import { guideKeys } from '../content/public-urls';
import { RESOURCE_INDEX, resourceUrl } from '../content/resource-index';
import { guideDetails } from './guides';

@Component({
  selector: 'sfu-teacher-guide',
  imports: [Header, Footer, TeacherCard, UiIcon, RouterLink],
  providers: [PublicPageMetadata],
  templateUrl: './teacher-guide.html',
  styleUrl: './teacher-guide.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TeacherGuidePage {
  private readonly route = inject(ActivatedRoute);
  private readonly profiles = inject(ProfileService);
  private readonly bookings = inject(BookingsApi);
  private readonly metadata = inject(PublicPageMetadata);
  protected readonly local = this.route.snapshot.url[0]?.path === 'locations';
  protected readonly section = this.local ? 'Locations' : 'Subjects';
  protected readonly base = this.local ? '/locations' : '/subjects';
  protected readonly title = this.local ? 'Find a teacher by location' : 'Find a teacher by subject';
  protected readonly intro = this.local ?
    'Choose where you learn to see teachers who offer online lessons there. Compare times in a local time zone and prepare a question for your first lesson.' :
    'Choose a subject to explore teachers, try a practice question and see what to bring to your first online lesson.';
  protected readonly guides = guideKeys.map(guideDetails).filter(item => Boolean(item.city) === this.local);
  protected readonly current = signal<ReturnType<typeof guideDetails> | undefined>(undefined);
  protected readonly state = signal<'index' | 'missing' | 'loading' | 'ready' | 'error'>('index');
  protected readonly teachers = signal<PublicTeacherListItem[]>([]);
  protected readonly total = signal(0);
  protected readonly previews = signal<Record<string, TeacherBookingPreview>>({});
  protected readonly retry = new Subject<void>();
  protected readonly resourceUrl = resourceUrl;
  protected resourceTitle(slug: string) {
    return RESOURCE_INDEX.find(item => item.slug === slug)?.title;
  }

  constructor() {
    combineLatest([this.route.paramMap, this.retry.pipe(startWith(undefined))]).pipe(
      switchMap(([params]) => this.load(params.get('guide'))),
      takeUntilDestroyed()
    ).subscribe();
  }

  private load(key: string | null) {
    const guide = this.guides.find(item => item.key === key);
    this.current.set(guide);
    this.teachers.set([]);
    this.total.set(0);
    this.previews.set({});
    if (!key) {
      this.state.set('index');
      this.metadata.set(this.title, this.intro, this.base, undefined, { entries: this.guides });
      return EMPTY;
    }
    if (!guide) {
      this.state.set('missing');
      this.metadata.unavailable(404);
      return EMPTY;
    }
    this.state.set('loading');
    this.metadata.exclude();
    return this.profiles.listPublicTeachers({ guide: guide.key, page: 1, limit: 3 }, true).pipe(
      switchMap(result => {
        this.teachers.set(result.teachers);
        this.total.set(result.total);
        this.state.set('ready');
        this.metadata.set(guide.title, guide.intro, guide.path, undefined, {
          entries: result.teachers.map(t => ({ name: t.displayName, path: '/teachers/' + encodeURIComponent(t.teacherId) }))
        });
        if (!result.teachers.length) {
          this.metadata.exclude();
          return EMPTY;
        }
        return this.bookings.previews(result.teachers.map(t => t.teacherId)).pipe(
          tap(rows => this.previews.set(Object.fromEntries(rows.map(row => [row.teacherId, row])))),
          catchError(() => EMPTY)
        );
      }),
      catchError(() => {
        this.state.set('error');
        this.metadata.unavailable(503);
        return EMPTY;
      })
    );
  }
}
