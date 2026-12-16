import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

type RevealVariant = '' | 'rise' | 'zoom';

const ITEM_FRAMES: Record<string, Keyframe[]> = {
  rise: [{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }],
  left: [{ opacity: 0, transform: 'translateX(-36px)' }, { opacity: 1, transform: 'none' }],
  right: [{ opacity: 0, transform: 'translateX(36px)' }, { opacity: 1, transform: 'none' }],
  zoom: [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }],
};
const EASING = 'cubic-bezier(.22, 1, .36, 1)';
const ITEM_STAGGER_MS = 80;
const MAX_STAGGER_MS = 640;

/**
 * One entrance per section; content remains visible without motion support.
 * Children marked `data-reveal` (optionally `="left" | "right" | "zoom"`) arrive one after another
 * once the section scrolls into view. Every animation is finite and `fill: backwards`, so nothing
 * keeps running or overrides styles after it settles.
 */
@Directive({ selector: '[sfuReveal]', standalone: true })
export class RevealOnScroll {
  readonly sfuReveal = input<RevealVariant>('');
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const view = this.element.ownerDocument.defaultView;
      if (!view || typeof IntersectionObserver === 'undefined' || typeof this.element.animate !== 'function') return;
      const preference = view.matchMedia('(prefers-reduced-motion: reduce)');
      if (preference.matches) return;

      const animations: Animation[] = [];
      const cancelAll = () => animations.splice(0).forEach(animation => animation.cancel());
      const reveal = (animate: boolean) => {
        if (!this.element.classList.contains('reveal-pending')) return;
        this.element.classList.remove('reveal-pending');
        observer.disconnect();
        if (animate) this.play(animations);
      };
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) reveal(!preference.matches);
      });
      const onFocus = () => { reveal(false); cancelAll(); };
      const onPreferenceChange = () => {
        if (preference.matches) { reveal(false); cancelAll(); }
      };

      // Only defer sections below the initial viewport; first-screen content is immediate.
      if (this.element.getBoundingClientRect().top >= view.innerHeight) {
        this.element.classList.add('reveal-pending');
        observer.observe(this.element);
      }
      this.element.addEventListener('focusin', onFocus);
      preference.addEventListener('change', onPreferenceChange);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        cancelAll();
        this.element.removeEventListener('focusin', onFocus);
        preference.removeEventListener('change', onPreferenceChange);
      });
    });
  }

  private play(animations: Animation[]): void {
    const items = [...this.element.querySelectorAll<HTMLElement>('[data-reveal]')];
    const variant = this.sfuReveal();
    const sectionFrames: Keyframe[] = variant === 'zoom'
      ? [{ opacity: 0, transform: 'scale(.965)' }, { opacity: 1, transform: 'none' }]
      : items.length
        // Items carry the movement, so the section itself only fades in.
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }];
    animations.push(this.element.animate(sectionFrames, { duration: variant === 'zoom' ? 760 : 480, easing: EASING }));

    // pathLength="1" keeps the drawing speed independent of the SVG coordinate system.
    // Cancel on focus or reduced motion just like the surrounding section.
    this.element.querySelectorAll<SVGPathElement>('path[data-trace]').forEach((path, index) => {
      animations.push(path.animate([
        { strokeDasharray: '1 1', strokeDashoffset: 1 },
        { strokeDasharray: '1 1', strokeDashoffset: 0 },
      ], {
        duration: 1150,
        delay: 240 + Math.min(index, 3) * 170,
        easing: 'cubic-bezier(.32, 0, .22, 1)',
        fill: 'backwards',
      }));
    });

    items.forEach((item, index) => {
      const frames = ITEM_FRAMES[item.dataset['reveal'] || 'rise'] ?? ITEM_FRAMES['rise']!;
      animations.push(item.animate(frames, {
        duration: 720,
        delay: Math.min(120 + index * ITEM_STAGGER_MS, MAX_STAGGER_MS),
        easing: EASING,
        fill: 'backwards',
      }));
    });
  }
}
