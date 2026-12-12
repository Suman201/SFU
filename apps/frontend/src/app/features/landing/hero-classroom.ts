import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject } from '@angular/core';

/**
 * Decorative preview of a live lesson for the home hero.
 * Every animation is finite (a single whiteboard "draw-through" of about five seconds),
 * so the page settles; with reduced motion the finished board is shown immediately.
 * While the hero is on screen, scrolling moves the room and its cards at different rates (a light
 * parallax driven by scroll position, not by a running animation).
 */
@Component({
  selector: 'sfu-hero-classroom',
  standalone: true,
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="room">
      <div class="chrome">
        <i></i><i></i><i></i>
        <span class="title">Fractions · Class 6</span>
        <span class="rec"><span class="rec-dot"></span>REC 24:18</span>
      </div>
      <div class="board">
        <svg viewBox="0 0 700 400" preserveAspectRatio="xMinYMid meet">
          <g class="ink" stroke-width="4">
            <path class="draw" style="--len:40;--delay:.3s" d="M60 60 L60 92" />
            <path class="draw" style="--len:50;--delay:.5s" d="M42 108 L82 108" />
            <path class="draw" style="--len:70;--delay:.7s" d="M48 128 C 60 112, 80 122, 66 140 L 48 158 L 82 158" />
            <path class="draw" style="--len:60;--delay:1s" d="M112 110 L148 110 M130 92 L130 128" />
            <path class="draw" style="--len:40;--delay:1.2s" d="M190 60 L190 92" />
            <path class="draw" style="--len:50;--delay:1.35s" d="M172 108 L212 108" />
            <path class="draw" style="--len:80;--delay:1.5s" d="M200 126 L178 150 L212 150 M204 126 L204 164" />
            <path class="draw" style="--len:60;--delay:1.85s" d="M240 102 L276 102 M240 118 L276 118" />
          </g>
          <g class="ink teal" stroke-width="5">
            <path class="draw" style="--len:80;--delay:2.1s" d="M306 58 C 322 46, 340 56, 326 70 C 344 74, 340 96, 312 94" />
            <path class="draw" style="--len:50;--delay:2.4s" d="M298 108 L340 108" />
            <path class="draw" style="--len:80;--delay:2.55s" d="M330 126 L308 150 L342 150 M334 126 L334 164" />
            <ellipse class="draw coral" style="--len:330;--delay:2.9s" cx="322" cy="110" rx="46" ry="66" stroke-width="3" transform="rotate(-6 322 110)" />
          </g>
          <g class="appear" style="--delay:3.3s">
            <rect class="fill-teal" x="40" y="220" width="200" height="40" rx="8" />
            <rect class="slot" x="244" y="220" width="200" height="40" rx="8" />
          </g>
          <g class="appear" style="--delay:3.7s">
            <rect class="fill-teal" x="40" y="276" width="98" height="40" rx="8" />
            <rect class="fill-teal" x="142" y="276" width="98" height="40" rx="8" />
            <rect class="fill-coral" x="244" y="276" width="98" height="40" rx="8" />
            <rect class="slot" x="346" y="276" width="98" height="40" rx="8" />
          </g>
          <path class="ink coral draw" style="--len:190;--delay:4.1s" stroke-width="3" d="M150 352 C 200 340, 260 362, 330 340" />
          <text class="appear note" style="--delay:4.4s" x="160" y="378">same-size pieces!</text>
        </svg>
        <div class="cursor"><svg viewBox="0 0 24 24"><path d="M3 2l7 19 2.6-8.4L21 10z" /></svg><span>Teacher</span></div>
      </div>
      <div class="tile teacher"><img src="/assets/images/hero-teacher.webp" alt="" width="353" height="263" /><span>Teacher</span></div>
      <div class="tile learner"><span class="avatar">AK</span><span>Learner</span></div>
      <div class="toolbar">
        <span class="on"><svg viewBox="0 0 24 24"><path d="M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18z" /></svg></span>
        <span><svg viewBox="0 0 24 24"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m22 8-6 4 6 4z" /></svg></span>
        <span><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 19v3" /></svg></span>
        <span><svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z" /></svg></span>
        <span class="end"><svg viewBox="0 0 24 24"><path d="M3 14c5-5 13-5 18 0l-2.5 2.5-3-1.5v-2c-2-.7-5-.7-7 0v2l-3 1.5z" /></svg></span>
      </div>
    </div>
    <div class="float question" style="--delay:1.6s"><span class="icon amber">✋</span><span><b>A hand is raised</b><small>“Why do we use quarters?”</small></span></div>
    <div class="float saved" style="--delay:4.6s"><span class="icon teal"><svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7" /></svg></span><span><b>Board saved to class</b><small>Notes ready after the lesson</small></span></div>
  `,
  styles: [`
    :host {
      --room: #0f1a1d;
      --board: light-dark(#fbfcfb, #1a2c31);
      --board-dot: light-dark(rgba(20, 33, 37, .12), rgba(239, 246, 245, .1));
      --board-ink: light-dark(#142125, #eff6f5);
      --board-teal: light-dark(#0b7973, #78c9bf);
      --board-coral: light-dark(#e07a3f, #ffae85);
      --ease: cubic-bezier(.22, 1, .36, 1);
      position: relative;
      display: block;
      width: 100%;
      aspect-ratio: 1.12;
      max-width: 620px;
      margin-inline: auto;
    }
    svg { display: block; }
    .room { position: absolute; inset: 0 2% 6% 4%; overflow: hidden; border-radius: 26px; background: var(--room); box-shadow: 0 50px 90px -40px rgba(10, 20, 24, .65), inset 0 0 0 1px rgba(255, 255, 255, .06); }
    .chrome { display: flex; align-items: center; gap: 7px; height: 48px; padding: 0 18px; border-bottom: 1px solid rgba(255, 255, 255, .07); color: #c7d8da; font-size: 12.5px; }
    .chrome i { width: 10px; height: 10px; border-radius: 50%; background: #ff6b5f; }
    .chrome i:nth-child(2) { background: #ffc23d; } .chrome i:nth-child(3) { background: #2fcf73; }
    .title { margin-left: 12px; color: #eff6f5; font-weight: 600; }
    .rec { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; padding: 4px 10px; border-radius: 999px; background: rgba(255, 151, 96, .14); color: #ffae85; font-weight: 600; }
    .rec-dot { width: 7px; height: 7px; border-radius: 50%; background: #ff9760; }
    .board { position: absolute; inset: 60px 16px 74px; overflow: hidden; border-radius: 16px; background: var(--board) radial-gradient(var(--board-dot) 1px, transparent 1px) 0 0 / 20px 20px; }
    .board > svg { position: absolute; inset: 0 0 0 6px; width: 100%; height: 100%; }
    .ink { fill: none; stroke: var(--board-ink); stroke-linecap: round; stroke-linejoin: round; }
    .teal { stroke: var(--board-teal); } .coral { stroke: var(--board-coral); }
    .fill-teal { fill: var(--board-teal); } .fill-coral { fill: var(--board-coral); }
    .slot { fill: none; stroke: var(--board-dot); stroke-width: 2; stroke-dasharray: 6 6; }
    .note { fill: var(--board-coral); font: italic 19px 'Newsreader', Georgia, serif; }
    .tile { position: absolute; right: 30px; width: 24%; aspect-ratio: 1.38; overflow: hidden; border: 2px solid var(--room); border-radius: 14px; box-shadow: 0 14px 30px -12px rgba(0, 0, 0, .5); }
    .tile > span:last-child { position: absolute; left: 8px; bottom: 7px; padding: 3px 8px; border-radius: 999px; background: rgba(15, 26, 29, .68); color: #fff; font-size: 11px; font-weight: 600; }
    .tile img { width: 100%; height: 100%; object-fit: cover; }
    .teacher { top: 68px; box-shadow: 0 0 0 3px #0b7973, 0 14px 30px -12px rgba(0, 0, 0, .5); }
    .learner { top: calc(68px + 19%); display: grid; place-items: center; background: linear-gradient(135deg, #ffb48a, #ff9760); }
    .avatar { display: grid; place-items: center; width: 44%; aspect-ratio: 1; border-radius: 50%; background: rgba(255, 255, 255, .92); color: #a2451e; font-size: 16px; font-weight: 700; }
    .toolbar { position: absolute; left: 50%; bottom: 16px; display: flex; flex-wrap: nowrap; width: max-content; gap: 6px; padding: 6px; border: 1px solid rgba(255, 255, 255, .1); border-radius: 999px; background: rgba(255, 255, 255, .07); transform: translateX(-50%); }
    .toolbar span { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; color: #cfe0e2; }
    .toolbar .on { background: #0b7973; color: #fff; }
    .toolbar .end { width: 52px; border-radius: 999px; background: #d9484d; color: #fff; }
    .toolbar svg, .float .icon svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .cursor { position: absolute; left: 62%; top: 72%; z-index: 1; }
    .cursor svg { width: 22px; height: 22px; fill: #ff9760; stroke: #fff; stroke-width: 1.5; }
    .cursor span { position: absolute; left: 18px; top: 18px; padding: 3px 9px; border-radius: 999px; background: #ff9760; color: #142125; font-size: 11px; font-weight: 700; white-space: nowrap; }
    .float { position: absolute; z-index: 2; display: flex; align-items: center; gap: 10px; padding: 10px 14px 10px 10px; border: 1px solid var(--line); border-radius: 16px; background: var(--panel); color: var(--text); box-shadow: 0 20px 40px -18px rgba(10, 20, 24, .45); font-size: 13px; line-height: 1.3; }
    .float b { display: block; font-size: 13.5px; }
    .float small { color: var(--muted); font-size: 12.5px; }
    .float .icon { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 11px; }
    .amber { background: light-dark(#fff3c9, #4a3d1d); } .teal { background: var(--accent-soft); color: var(--accent-strong); }
    .question { left: -6%; top: -3%; }
    .saved { right: -2%; bottom: 0; }

    @media (prefers-reduced-motion: no-preference) {
      .draw { stroke-dasharray: var(--len); stroke-dashoffset: var(--len); animation: draw .9s var(--ease) var(--delay) forwards; }
      .appear { opacity: 0; animation: appear .6s var(--ease) var(--delay) forwards; }
      .float { opacity: 0; animation: float-in .8s var(--ease) var(--delay) forwards; }
      .cursor { animation: cursor 4.2s var(--ease) .4s both; }
      .room { animation: room-in 1s var(--ease) both; translate: 0 calc(var(--shift, 0px) * .1); }
      .float { translate: 0 calc(var(--shift, 0px) * -.14); }
      .cursor { translate: 0 calc(var(--shift, 0px) * -.05); }
    }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    @keyframes appear { to { opacity: 1; } }
    @keyframes float-in { from { opacity: 0; transform: translateY(14px) scale(.96); } to { opacity: 1; transform: none; } }
    @keyframes room-in { from { opacity: 0; transform: translateY(18px); } }
    @keyframes cursor {
      0% { transform: translate(-180%, -500%); }
      40% { transform: translate(40%, -380%); }
      75% { transform: translate(-120%, -60%); }
      100% { transform: none; }
    }
    @media (max-width: 620px) {
      :host { aspect-ratio: .98; }
      .room { inset: 0 0 8% 0; }
      .board { inset: 56px 10px 66px; }
      .tile { right: 18px; width: 26%; }
      .toolbar span { width: 32px; height: 32px; }
      .toolbar .end { width: 44px; }
      .question { left: 2%; top: auto; bottom: 0; }
      .saved { display: none; }
    }
    @media (forced-colors: active) { .room { border: 1px solid CanvasText; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroClassroom {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const view = this.host.ownerDocument.defaultView;
      if (!view) return;
      const preference = view.matchMedia('(prefers-reduced-motion: reduce)');
      let frame = 0;
      const update = () => {
        frame = 0;
        if (preference.matches) { this.host.style.removeProperty('--shift'); return; }
        // Stop once the hero has scrolled away; nothing moves off screen.
        this.host.style.setProperty('--shift', `${Math.round(Math.min(view.scrollY, view.innerHeight))}px`);
      };
      const onScroll = () => { if (!frame) frame = view.requestAnimationFrame(update); };
      view.addEventListener('scroll', onScroll, { passive: true });
      preference.addEventListener('change', update);
      update();
      destroyRef.onDestroy(() => {
        view.removeEventListener('scroll', onScroll);
        preference.removeEventListener('change', update);
        if (frame) view.cancelAnimationFrame(frame);
      });
    });
  }
}
