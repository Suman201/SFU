import { Releases as ReleaseState } from '../../core/services/releases';
import { UiIcon } from '../../shared/ui-icon/ui-icon';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import type { CmsPage, CmsPageBlock } from '@native-sfu/contracts';
import { ProfileService } from '../../core/services/profile.service';
import { BookingsApi } from '../../core/services/bookings-api.service';
import { TeacherCard } from '../../shared/teacher-card/teacher-card';
import type {
  PublicTeacherListItem,
  TeacherBookingPreview,
} from '@native-sfu/contracts';
import { CmsService } from '../../core/services/cms.service';
import { RESOURCE_INDEX, resourceUrl } from '../content/resource-index';
import { SUBJECT_GUIDES } from '@native-sfu/contracts';
import { PublicPageMetadata } from '../content/public-page-metadata';
import { Footer } from '../../shared/footer/footer';
import { Header } from '../../shared/header/header';
import { LearningJourney } from './learning-journey';
import { RevealOnScroll } from './reveal-on-scroll';
import { HeroBackdrop } from './hero-backdrop';
import { TeacherSpotlight } from './teacher-spotlight';
import { LessonSketch } from './lesson-sketch';
import { HeroClassroom } from './hero-classroom';

@Component({
  selector: 'sfu-landing',
  standalone: true,
  imports: [UiIcon, Footer, Header, RouterLink, TeacherCard, LearningJourney, RevealOnScroll, HeroBackdrop, HeroClassroom, TeacherSpotlight, LessonSketch],
  providers: [PublicPageMetadata],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Landing implements OnInit {
  protected readonly releases = inject(ReleaseState);
  private readonly destroyRef = inject(DestroyRef);
  private readonly metadata = inject(PublicPageMetadata);
  private readonly profiles = inject(ProfileService);
  private readonly bookings = inject(BookingsApi);
  protected readonly teachers = signal<PublicTeacherListItem[]>([]);
  protected readonly promotedTeachers = signal<PublicTeacherListItem[]>([]);
  protected readonly previews = signal<Record<string, TeacherBookingPreview>>(
    {},
  );
  protected readonly teachersLoading = signal(true);
  protected readonly teachersError = signal(false);
  protected readonly directoryEmpty = signal(false);
  private readonly cms = inject(CmsService);
  private readonly router = inject(Router);
  protected readonly cmsHome = signal<CmsPage | null>(null);
  protected readonly search = signal('');
  protected readonly suggestedSubjects = [
    { label: 'Mathematics', query: 'Mathematics' },
    { label: 'English', query: 'English' },
    { label: 'Coding', query: 'Coding' },
  ];
  protected subjectPath(name: string) {
    const key = SUBJECT_GUIDES.find(slug => slug === name.toLowerCase());
    return key ? '/subjects/' + key : undefined;
  }
  protected readonly stripSubjects = [
    'Mathematics', 'Spoken English', 'Python', 'Physics', 'Chemistry', 'Hindi',
    'Biology', 'JavaScript', 'Accountancy', 'French', 'Music theory', 'IELTS preparation',
  ];
  protected readonly featuredResources = RESOURCE_INDEX.filter((item) =>
    [
      'learning-mathematics-online',
      'prepare-for-your-first-lesson',
      'plan-your-first-online-class',
    ].includes(item.slug),
  );
  protected readonly resourceUrl = resourceUrl;
  protected readonly faqs = [
    {
      question: 'How do I find the right teacher?',
      answer:
        'Start with a subject or skill, then filter by language and availability. Each public teacher profile shows their teaching background and available classes so you can decide what fits.',
    },
    {
      question: 'What do I need to join a class?',
      answer:
        'A reliable internet connection and a computer with a supported browser, microphone and speakers. Check your camera and audio in device settings before joining.',
    },
    {
      question: 'Can I revisit a lesson afterward?',
      answer:
        'When your teacher records and publishes a class, you can revisit it along with the materials they share. Recording availability depends on the class and your access.',
    },
    {
      question: 'Can I ask my teacher a question after class?',
      answer:
        'Yes. Open the completed lesson and use “Ask the teacher”. Describe the example or step you need help with and what you have already tried, then return to the private thread for replies.',
    },
    {
      question: 'Where can I see lesson prices and billing documents?',
      answer:
        'Check the teacher’s published offer and the final checkout amount before paying. After a purchase, sign in and open Account → Billing for supported payment history and available invoices or refund information.',
    },
    {
      question: 'How can I teach on Sapiovian?',
      answer:
        'Contact our team to learn about teacher access. If you already have a teacher account, sign in to set up your profile, manage classes and start teaching.',
    },
  ];
  ngOnInit(): void {
    this.updateMetadata();
    if (this.releases.allowed('teacherDiscovery')) this.loadTeachers();
    this.cms
      .getPublishedPage('home', 'en', true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.cmsHome.set(page);
          this.updateMetadata();
        },
        error: () => this.cmsHome.set(null),
      });
  }
  protected loadTeachers(): void {
    this.teachersLoading.set(true);
    this.teachersError.set(false);
    this.directoryEmpty.set(false);
    this.promotedTeachers.set([]);
    this.previews.set({});
    this.profiles
      .listPublicTeachers({ limit: 12 }, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.directoryEmpty.set(response.total === 0);
          // Keep paid placements distinct from organic previews and preserve the API's campaign order.
          const promoted = response.teachers
            .filter(teacher => teacher.promoted && teacher.promotionPlacement === 'marketplace_featured')
            .slice(0, 5);
          this.promotedTeachers.set(promoted);
          const teachers = response.teachers
            .filter((teacher) => !teacher.promoted)
            .slice(0, 3);
          this.teachers.set(teachers);
          this.teachersLoading.set(false);
          const previewIds = [...promoted, ...teachers].map(teacher => teacher.teacherId);
          if (previewIds.length)
            this.bookings
              .previews(previewIds)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({
                next: (rows) =>
                  this.previews.set(
                    Object.fromEntries(rows.map((row) => [row.teacherId, row])),
                  ),
                error: () => undefined,
              });
        },
        error: () => {
          this.teachersLoading.set(false);
          this.teachersError.set(true);
        },
      });
  }
  protected updateSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }
  protected findTeacher(event: Event): void {
    event.preventDefault();
    void this.router.navigate(['/teachers'], {
      queryParams: { q: this.search().trim() || null },
    });
  }
  protected heroTitle(): string {
    return this.cmsHome()?.title || 'Make sense of it. With the right teacher.';
  }
  protected heroLead(): string {
    return (
      this.cmsHome()?.summary ||
      'Find a teacher for school, university, languages or a new skill. Learn together in a live online classroom, with room for your questions.'
    );
  }
  private updateMetadata(): void {
    this.metadata.set(
      this.cmsHome()?.seo?.metaTitle || 'Live online lessons with teachers',
      this.cmsHome()?.seo?.metaDescription || this.heroLead(),
      '/', this.cmsHome()?.seo?.canonicalUrl,
    );
  }
  protected internalUrl(url: string) {
    return url.startsWith('/') ? this.router.parseUrl(url) : null;
  }
  protected homeSections(): CmsPageBlock[] {
    return this.cmsHome()?.sections ?? [];
  }
}
