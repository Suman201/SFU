import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, signal } from '@angular/core';

/** The grid follows the scroll. The lighting settles once. */
@Component({
  selector: 'sfu-hero-backdrop',
  standalone: true,
  host: { 'aria-hidden': 'true', '[class.running]': 'running()', '[class.settled]': 'settled()' },
  template: '<div class="light" (animationend)="finish($event)"></div><div class="grid"></div><div class="texture"></div>',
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
    .grid {
      position: absolute;
      inset: -56px 0;
      background-image:
        linear-gradient(currentColor 1px, transparent 1px),
        linear-gradient(90deg, currentColor 1px, transparent 1px);
      background-size: 56px 56px;
      opacity: .055;
      mask-image: radial-gradient(ellipse 66% 60% at 60% 36%, #000 25%, transparent 86%);
    }
    .texture { opacity: .022; background-image: url('/assets/textures/learning-paper.svg'); }
    @media (prefers-reduced-motion: no-preference) {
      :host(:not(.settled)) .light { animation: learning-light 4s cubic-bezier(.2,.65,.3,1) both paused; }
      :host(:not(.settled)) .grid { animation: paper-arrive 4s var(--home-ease) both paused; }
      :host(.running) :is(.light, .grid) { animation-play-state: running; }
    }
    @keyframes paper-arrive {
      from { transform: translate3d(-14px, -12px, 0); opacity: .02; }
    }
    @keyframes learning-light {
      from { opacity: .45; transform: translate3d(-1.5%, 1%, 0) scale(1.04); }
      to { opacity: 1; transform: none; }
    }
    @media (forced-colors: active), print { :host { display: none; } }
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
      const grid = this.host.querySelector<HTMLElement>('.grid')!;
      let visible = false;
      let frame = 0;
      const positionGrid = () => {
        frame = 0;
        grid.style.translate = `0 ${Math.min(42, Math.max(0, view.scrollY) * .05)}px`;
      };
      const onScroll = () => {
        if (!frame) frame = view.requestAnimationFrame(positionGrid);
      };
      const stopTracking = () => {
        view.removeEventListener('scroll', onScroll);
        if (frame) view.cancelAnimationFrame(frame);
        frame = 0;
      };
      const reconcile = () => {
        const active = visible && !document.hidden && !preference.matches;
        this.running.set(active && !this.settled());
        stopTracking();
        if (preference.matches) grid.style.removeProperty('translate');
        if (active) {
          positionGrid();
          view.addEventListener('scroll', onScroll, { passive: true });
        }
      };
      const observer = new IntersectionObserver(entries => { visible = entries.some(entry => entry.isIntersecting); reconcile(); });
      observer.observe(this.host);
      document.addEventListener('visibilitychange', reconcile);
      preference.addEventListener('change', reconcile);
      destroyRef.onDestroy(() => {
        stopTracking();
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
