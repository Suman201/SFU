import { Releases as ReleaseState } from '../../core/services/releases';
import { UiIcon } from '../ui-icon/ui-icon';
import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  PublicTeacherListItem,
  TeacherBookingPreview,
} from '@native-sfu/contracts';
import { CurrencyService } from '../../core/services/currency.service';
import { ProfileService } from '../../core/services/profile.service';
import { PromotionTrackingDirective } from '../promotions/promotion-tracking';

@Component({
  selector: 'sfu-teacher-card',
  standalone: true,
  imports: [UiIcon, RouterLink, PromotionTrackingDirective],
  templateUrl: './teacher-card.html',
  styleUrl: './teacher-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--teacher-tint]': 'tints[tone % tints.length]',
  },
})
export class TeacherCard {
  protected readonly releases = inject(ReleaseState);
  @Input({ required: true }) teacher!: PublicTeacherListItem;
  @Input() timeZone?: string;
  @Input() preview?: TeacherBookingPreview;
  @Input() showBooking = true;
  @Input() tone = 0;
  @Input() headingLevel: 2 | 3 = 2;
  @Input() subjects: string[] = [];
  protected readonly tints = ['var(--teacher-tint-1)', 'var(--teacher-tint-2)', 'var(--teacher-tint-3)', 'var(--teacher-tint-4)'];
  protected readonly money = inject(CurrencyService);
  private readonly profiles = inject(ProfileService);
  protected readonly failedImage = signal('');
  protected image(): string {
    return this.profiles.resolveMediaUrl(this.teacher.avatarUrl);
  }
  protected initials(): string {
    return this.teacher.displayName.trim()
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }
  protected reviewSummary(): { averageRating: number | null; reviewCount: number } {
    const summary = this.teacher.reviewSummary;
    return summary && Number.isInteger(summary.reviewCount) && summary.reviewCount > 0 && summary.averageRating !== null && Number.isFinite(summary.averageRating) && summary.averageRating >= 1 && summary.averageRating <= 5
      ? summary : { averageRating: null, reviewCount: 0 };
  }
  protected nextTime(value: string): string {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: this.timeZone,
      timeZoneName: 'short',
    }).format(new Date(value));
  }
}
