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
    '[style.--card-banner]': 'banners[tone % banners.length]',
  },
})
export class TeacherCard {
  @Input({ required: true }) teacher!: PublicTeacherListItem;
  @Input() preview?: TeacherBookingPreview;
  @Input() showBooking = true;
  @Input() tone = 0;
  @Input() headingLevel: 2 | 3 = 2;
  @Input() subjects: string[] = [];
  protected readonly tints = ['var(--teacher-tint-1)', 'var(--teacher-tint-2)', 'var(--teacher-tint-3)', 'var(--teacher-tint-4)'];
  /** Banner colours rotate with the card position, using the product palette. */
  protected readonly banners = [
    'linear-gradient(135deg, #0b7973, #17b8d5)',
    'linear-gradient(135deg, #ff9760, #ffd150)',
    'linear-gradient(135deg, #203438, #0b7973)',
    'linear-gradient(135deg, #09665f, #84b4b0)',
  ];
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
  /** Compact time for the banner pill, for example "Mon, 7:30 PM". */
  protected shortTime(value: string): string {
    return new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
  }
  protected nextTime(value: string): string {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(value));
  }
}
