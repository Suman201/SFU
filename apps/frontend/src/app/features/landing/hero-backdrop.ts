import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, signal } from '@angular/core';

/** A finite compositor animation; the settled surface is the no-JavaScript fallback. */
@Component({
  selector: 'sfu-hero-backdrop',
  standalone: true,
  host: { 'aria-hidden': 'true', '[class.running]': 'running()', '[class.settled]': 'settled()' },
  template: '<div class="light" (animationend)="finish($event)"></div><div class="texture"></div>',
  styles: [`
    :host { position: absolute; inset: 0; z-index: -1; overflow: clip; pointer-events: none; }
    .light, .texture { position: absolute; inset: 0; }
    .light {
      background:
        linear-gradient(112deg, light-dark(color-mix(in srgb, var(--brand-green) 15%, transparent), color-mix(in srgb, var(--brand-green) 20%, transparent)), transparent 43%),
        linear-gradient(248deg, light-dark(color-mix(in srgb, var(--brand-rose) 10%, transparent), color-mix(in srgb, var(--brand-rose) 8%, transparent)), transparent 43%),
        linear-gradient(18deg, color-mix(in srgb, var(--brand-amber) 4%, transparent), transparent 38%);
      mask-image: linear-gradient(#000 65%, transparent);
    }
    .texture { opacity: .022; background-image: url('/assets/textures/learning-paper.svg'); }
    @media (prefers-reduced-motion: no-preference) {
      :host(:not(.settled)) .light { animation: learning-light 4s cubic-bezier(.2,.65,.3,1) both paused; }
      :host(.running) .light { animation-play-state: running; will-change: transform, opacity; }
    }
    @keyframes learning-light {
      from { opacity: .45; transform: translate3d(-1.5%, 1%, 0) scale(1.04); }
      to { opacity: 1; transform: none; }
    }
    @media (forced-colors: active) { :host { display: none; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroBackdrop {
  protected readonly running = signal(false);
  protected readonly settled = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const document = this.host.ownerDocument;
      const view = document.defaultView;
      if (!view || typeof IntersectionObserver === 'undefined') return;
      const preference = view.matchMedia('(prefers-reduced-motion: reduce)');
      let visible = false;
      const reconcile = () => this.running.set(visible && !document.hidden && !preference.matches && !this.settled());
      const observer = new IntersectionObserver(entries => { visible = entries.some(entry => entry.isIntersecting); reconcile(); });
      observer.observe(this.host);
      document.addEventListener('visibilitychange', reconcile);
      preference.addEventListener('change', reconcile);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        document.removeEventListener('visibilitychange', reconcile);
        preference.removeEventListener('change', reconcile);
      });
    });
  }

  protected finish(event: AnimationEvent): void {
    if (event.target !== event.currentTarget) return;
    this.settled.set(true);
    this.running.set(false);
  }
}
