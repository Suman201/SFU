import { UiIcon } from '../ui-icon/ui-icon';
import { Component, Input, inject, signal } from '@angular/core';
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
  host: { '[class.featured]': "presentation === 'featured'" },
})
export class TeacherCard {
  @Input({ required: true }) teacher!: PublicTeacherListItem;
  @Input() preview?: TeacherBookingPreview;
  @Input() presentation: 'standard' | 'featured' = 'standard';
  @Input() headingLevel: 2 | 3 = 2;
  @Input() subjects: string[] = [];
  protected readonly money = inject(CurrencyService);
  private readonly profiles = inject(ProfileService);
  protected readonly failedImage = signal('');
  protected image(): string {
    return this.profiles.resolveMediaUrl(this.teacher.avatarUrl);
  }
  protected initials(): string {
    return this.teacher.displayName
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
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
