import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** Settle below-the-fold sections once, without hiding content or delaying interaction. */
@Directive({ selector: '[sfuScrollReveal]', standalone: true })
export class ScrollReveal {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);

    afterNextRender({ read: () => {
      const view = element.ownerDocument.defaultView;
      if (!view || !view.IntersectionObserver || !element.animate) return;
      const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
      if (reduced.matches || element.getBoundingClientRect().top < view.innerHeight) return;

      let animation: Animation | undefined;
      const observer = new view.IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        if (reduced.matches || element.matches(':focus-within')) {
          stop();
          return;
        }
        animation = element.animate(
          [{ opacity: 0.8, translate: '0 8px' }, { opacity: 1, translate: '0 0' }],
          { id: 'workspace-section-in', duration: 280, easing: 'cubic-bezier(.22, .8, .28, 1)' },
        );
        animation.onfinish = stop;
      });

      // Keyboard navigation and preference changes take effect even mid-animation.
      function stop() {
        observer.disconnect();
        animation?.cancel();
        element.removeEventListener('focusin', stop);
        reduced.removeEventListener('change', stop);
      }
      element.addEventListener('focusin', stop);
      reduced.addEventListener('change', stop);
      destroy.onDestroy(stop);
      observer.observe(element);
    } });
  }
}
