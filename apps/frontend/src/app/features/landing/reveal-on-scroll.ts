import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';

/** One entrance per section; content remains visible without motion support. */
@Directive({ selector: '[sfuReveal]', standalone: true })
export class RevealOnScroll {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const view = this.element.ownerDocument.defaultView;
      if (!view || typeof IntersectionObserver === 'undefined' || typeof this.element.animate !== 'function') return;
      const preference = view.matchMedia('(prefers-reduced-motion: reduce)');
      if (preference.matches) return;

      let animation: Animation | undefined;
      const reveal = (animate: boolean) => {
        if (!this.element.classList.contains('reveal-pending')) return;
        this.element.classList.remove('reveal-pending');
        observer.disconnect();
        if (animate) {
          animation = this.element.animate(
            [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }],
            { duration: 560, easing: 'cubic-bezier(.22, 1, .36, 1)' },
          );
        }
      };
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) reveal(!preference.matches);
      }, { threshold: 0.06 });
      const onFocus = () => { reveal(false); animation?.cancel(); };
      const onPreferenceChange = () => {
        if (preference.matches) { reveal(false); animation?.cancel(); }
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
        animation?.cancel();
        this.element.removeEventListener('focusin', onFocus);
        preference.removeEventListener('change', onPreferenceChange);
      });
    });
  }
}
