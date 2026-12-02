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
import { PublicPageMetadata } from '../content/public-page-metadata';
import { Footer } from '../../shared/footer/footer';
import { Header } from '../../shared/header/header';

@Component({
  selector: 'sfu-landing',
  standalone: true,
  imports: [UiIcon, Footer, Header, RouterLink, TeacherCard],
  providers: [PublicPageMetadata],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Landing implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly metadata = inject(PublicPageMetadata);
  private readonly profiles = inject(ProfileService);
  private readonly bookings = inject(BookingsApi);
  protected readonly teachers = signal<PublicTeacherListItem[]>([]);
  protected readonly previews = signal<Record<string, TeacherBookingPreview>>(
    {},
  );
  protected readonly teachersLoading = signal(true);
  protected readonly teachersError = signal(false);
  protected readonly topics = ['Mathematics', 'Languages', 'Science', 'Coding'];
  private readonly cms = inject(CmsService);
  private readonly router = inject(Router);
  protected readonly cmsHome = signal<CmsPage | null>(null);
  protected readonly search = signal('');
  protected readonly steps = [
    {
      title: 'Choose a teacher',
      body: 'Start with a subject and your learning goal. Compare teaching background, languages, lesson format and any published demo. Check the duration and available schedule to find a useful match.',
    },
    {
      title: 'Book and prepare',
      body: 'Review the lesson, time zone and final price before booking or enrolling. Complete payment when required and check your confirmation. Bring your questions and test your microphone and camera before class.',
    },
    {
      title: 'Keep learning',
      body: 'Join the live lesson from your dashboard. Afterward, return to shared resources and assigned work, or ask a private question linked to the class. Recordings are available when your teacher records and publishes them.',
    },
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
    this.loadTeachers();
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
    this.profiles
      .listPublicTeachers({ limit: 12 }, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          // Home previews use organic profiles; paid marketplace placements keep their own surface.
          const teachers = response.teachers
            .filter((teacher) => !teacher.promoted)
            .slice(0, 3);
          this.teachers.set(teachers);
          this.teachersLoading.set(false);
          if (teachers.length)
            this.bookings
              .previews(teachers.map((teacher) => teacher.teacherId))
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
    return (
      this.cmsHome()?.title || 'Find the right teacher. Learn from anywhere.'
    );
  }
  protected heroLead(): string {
    return (
      this.cmsHome()?.summary ||
      'Find a teacher for your goals, book a live lesson and work through difficult topics with video and a shared whiteboard. Keep available class resources and private follow-up questions connected to your learning.'
    );
  }
  private updateMetadata(): void {
    this.metadata.set(
      this.cmsHome()?.seo?.metaTitle || 'Live online lessons with teachers',
      this.cmsHome()?.seo?.metaDescription || this.heroLead(),
    );
  }
  protected internalUrl(url: string) {
    return url.startsWith('/') ? this.router.parseUrl(url) : null;
  }
  protected homeSections(): CmsPageBlock[] {
    return this.cmsHome()?.sections ?? [];
  }
}
