import { ResourceCatalogue } from '../content/resource-catalogue';
import { API_BASE_URL } from '../../core/services/app-environment';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { CmsPage, CmsPageBlock, ContactSubmissionCategory } from '@native-sfu/contracts';
import { catchError, combineLatest, distinctUntilChanged, finalize, map, of, switchMap, tap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CmsService } from '../../core/services/cms.service';
import { Footer } from '../../shared/footer/footer';
import { Header } from '../../shared/header/header';

import { PUBLIC_CONTENT, type PublicContentPage } from '../content/public-content';
import { PublicPageMetadata } from '../content/public-page-metadata';

@Component({
  selector: 'sfu-public-cms-page',
  standalone: true,
  imports: [ResourceCatalogue, DatePipe, Footer, Header, ReactiveFormsModule, RouterLink],
  providers: [PublicPageMetadata],
  templateUrl: './public-cms-page.html',
  styleUrl: './public-cms-page.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class PublicCmsPage implements OnInit {
  protected mediaUrl(url: string): string { return url.startsWith('/api/v1/cms/media/') ? API_BASE_URL + url.slice('/api/v1'.length) : url; }

  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly metadata = inject(PublicPageMetadata);
  private readonly cms = inject(CmsService);
  private readonly formBuilder = inject(FormBuilder);

  protected readonly page = signal<CmsPage | null>(null);
  protected readonly loading = signal(false);
  protected readonly faqQuery = signal('');
  protected readonly slug = signal('about');
  protected readonly submittingContact = signal(false);
  protected readonly contactSuccess = signal('');
  protected readonly contactError = signal('');
  protected readonly contactCategories: { value: ContactSubmissionCategory; label: string }[] = [
    { value: 'general', label: 'General question' },
    { value: 'sales', label: 'Plans and commercial questions' },
    { value: 'support', label: 'Account or payment support' },
    { value: 'partnership', label: 'Partnerships' },
    { value: 'teacher_interest', label: 'Teaching on Sapiovian' },
    { value: 'student_interest', label: 'Finding lessons' },
    { value: 'technical_issue', label: 'Technical help' },
  ];

  protected readonly contactForm = this.formBuilder.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(160)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    phone: ['', Validators.maxLength(40)],
    category: ['general' as ContactSubmissionCategory],
    subject: ['', [Validators.required, Validators.maxLength(180)]],
    message: ['', [Validators.required, Validators.maxLength(5000)]]
  });

  ngOnInit(): void {
    combineLatest([this.route.data, this.route.paramMap]).pipe(
      map(([data, params]) => typeof data['slug'] === 'string' ? data['slug'] : params.get('slug') || 'about'),
      distinctUntilChanged(),
      tap(slug => { this.slug.set(slug); this.page.set(null); this.faqQuery.set(''); this.loading.set(true); this.updateMetadata(); }),
      switchMap(slug => this.cms.getPublishedPage(slug, 'en', true).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(page => { this.page.set(page); this.loading.set(false); this.updateMetadata(); });
  }

  protected resourceCatalogue(): boolean { return this.slug() === 'resources' && !this.page() && !this.loading(); }

  protected fallback(): PublicContentPage {
    return PUBLIC_CONTENT[this.slug()] ?? { title: 'Page unavailable', summary: 'This page is not published or is no longer available.', body: '', pageType: 'page', sections: [] };
  }

  protected title(): string {
    return this.page()?.title ?? this.fallback().title;
  }

  protected summary(): string {
    const page = this.page();
    return page ? page.summary ?? '' : this.fallback().summary;
  }

  protected body(): string {
    const page = this.page();
    return page ? page.bodyMarkdown ?? '' : this.fallback().body;
  }

  protected eyebrow(): string {
    return this.fallback().eyebrow ?? 'Sapiovian';
  }

  protected parentLink() { return this.fallback().parent; }

  protected notice(): string | undefined {
    return this.page() ? undefined : this.fallback().notice;
  }

  protected actions() {
    return this.page() ? [] : this.fallback().actions ?? [];
  }

  protected sections(): CmsPageBlock[] {
    return this.page()?.sections ?? this.fallback().sections;
  }

  protected sectionId(section: CmsPageBlock, index: number): string {
    return 'topic-' + index + '-' + (section.blockId || section.title || 'section').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  }

  // Stable authored IDs also allow links from guides to a specific help topic.
  protected anchorId(section: CmsPageBlock, index: number): string {
    return section.blockId && /^[a-z][a-z0-9-]*$/.test(section.blockId) ? section.blockId : this.sectionId(section, index);
  }

  protected internalUrl(url: string) {
    return url.startsWith('/') ? this.router.parseUrl(url) : null;
  }

  protected hasFaq(): boolean {
    return this.sections().some(section => section.type === 'faq_list' && section.items?.length);
  }

  protected updateQuery(event: Event): void {
    this.faqQuery.set((event.target as HTMLInputElement).value);
  }

  protected visibleItems(section: CmsPageBlock) {
    const words = this.faqQuery().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (section.items ?? []).filter(item => section.type !== 'faq_list' || words.every(word =>
      `${section.title ?? ''} ${item.title ?? ''} ${item.label ?? ''} ${item.body ?? ''}`.toLowerCase().includes(word)));
  }

  protected faqMatches(): number {
    return this.sections().filter(section => section.type === 'faq_list').reduce((count, section) => count + this.visibleItems(section).length, 0);
  }

  private updateMetadata(): void {
    this.metadata.set(this.page()?.seo?.metaTitle || (this.page() ? this.title() : this.fallback().seo?.metaTitle || this.fallback().eyebrow || this.title()), this.page()?.seo?.metaDescription || (this.page() ? this.summary() : this.fallback().seo?.metaDescription || this.summary()));
  }

  protected updatedAt(): string | undefined {
    return this.page()?.publishedAt ?? this.page()?.updatedAt;
  }

  protected isContactPage(): boolean {
    return this.slug() === 'contact-us';
  }

  protected submitContact(): void {
    this.contactError.set('');
    this.contactSuccess.set('');
    if (this.contactForm.invalid) {
      this.contactForm.markAllAsTouched();
      this.contactError.set('Please complete your name, email, subject, and message.');
      return;
    }
    this.submittingContact.set(true);
    const value = this.contactForm.getRawValue();
    this.cms
      .submitContactSubmission({
        name: value.name,
        email: value.email,
        phone: value.phone,
        category: value.category,
        subject: value.subject,
        message: value.message,
        sourcePageSlug: 'contact-us'
      })
      .pipe(finalize(() => this.submittingContact.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ack) => {
          this.contactSuccess.set(`Thanks. Your message was received. Reference: ${ack.submissionId.slice(0, 8)}.`);
          this.contactForm.reset({ name: '', email: '', phone: '', category: 'general', subject: '', message: '' });
        },
        error: () => this.contactError.set('We could not send your message right now. Please try again shortly.')
      });
  }

}
