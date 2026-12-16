import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, input, output, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import 'wts-slider/element';
import type { WtsSliderElement } from 'wts-slider/element';
import type { WtsSliderOptions } from 'wts-slider';
import type { PublicTeacherListItem, TeacherBookingPreview } from '@native-sfu/contracts';
import { LessonSketch } from './lesson-sketch';
import { TeacherCard } from '../../shared/teacher-card/teacher-card';
import { UiIcon } from '../../shared/ui-icon/ui-icon';

@Component({
  selector: 'sfu-teacher-spotlight',
  standalone: true,
  imports: [RouterLink, TeacherCard, UiIcon, LessonSketch],
  host: { '[attr.data-count]': 'teachers().length' },
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './teacher-spotlight.html',
  styleUrl: './teacher-spotlight.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeacherSpotlight {
  readonly teachers = input.required<PublicTeacherListItem[]>();
  readonly previews = input<Record<string, TeacherBookingPreview>>({});
  readonly loading = input(false);
  readonly error = input(false);
  readonly retry = output<void>();
  protected readonly previous = signal(false);
  protected readonly next = signal(false);
  private readonly slider = viewChild<ElementRef<WtsSliderElement>>('slider');
  protected readonly sliderOptions: WtsSliderOptions = {
    slidesPerView: 'auto', slidesPerGroup: 1, height: 'auto', gap: 24,
    navigation: false, pagination: false, autoplay: false, loop: false,
    drag: true, wheel: true, keyboard: true, respectReducedMotion: true,
    regionRole: 'group',
    breakpoints: { 0: { gap: 16 }, 600: { gap: 24 } },
    messages: { visibleStatus: 'Showing {start}–{end} of {total} teachers' },
  };

  constructor() {
    afterRenderEffect(() => {
      this.teachers();
      this.slider()?.nativeElement.refresh();
      this.syncSlider();
    });
  }

  protected syncSlider(): void {
    const controller = this.slider()?.nativeElement.controller;
    this.previous.set(!!controller && controller.currentIndex > 0);
    this.next.set(!!controller && controller.currentIndex < controller.pageCount - 1);
  }

  protected move(direction: -1 | 1): void {
    const slider = this.slider()?.nativeElement;
    if (direction === 1) slider?.next();
    else slider?.previous();
  }
}
