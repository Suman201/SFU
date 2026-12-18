import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The question, fraction diagram and saved notes follow the same worked example. */
@Component({
  selector: 'sfu-hero-classroom',
  standalone: true,
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="prompt">
      <div class="float question" style="--delay:1.6s"><span class="icon amber"><svg viewBox="0 0 24 24"><path d="M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v8-5a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-13 4l-3-6c-1-2 1-3 2-2l2 2Z"/></svg></span><span><b>A hand is raised</b><small>“Why do we use quarters?”</small></span></div>
      <svg class="fractions" viewBox="0 0 290 100" focusable="false">
        <!-- The sectors use the same colours as the bars on the board. -->
        <path class="ink teal draw" style="--len:130;--delay:1.9s" d="M6 66Q36 37 60 47T105 38m-12 2 13-3-4 13" stroke-width="2.25"/>
        <g transform="translate(178 53) rotate(-12)" stroke-width="2.4">
          <path class="fill-teal appear" style="--delay:2.15s" d="M0 0V-38a38 38 0 0 0 0 76Z" />
          <path class="fill-coral appear" style="--delay:2.6s" d="M0 0V38a38 38 0 0 0 38-38Z"/>
          <path class="ink teal draw" style="--len:250;--delay:1.9s" d="M1-38C-46-40-55 36-1 38C50 40 50-40-1-38"/>
          <path class="ink teal draw" style="--len:160;--delay:2.2s" d="M-38 1L38-1M1-38-1 38"/>
        </g>
        <path class="ink coral draw" stroke-width="3" style="--len:60;--delay:2.8s" d="m222 25 9-13m1 23 17-6m-15 19 12 1"/>
      </svg>
    </div>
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
          <path class="cursor" d="M0 0 12 32l4-14 14-5Z" />
        </svg>
      </div>
      <div class="participants">
        <div class="tile teacher"><img src="/assets/images/hero-teacher.webp" decoding="async" alt="" width="353" height="263" /><span>Teacher</span></div>
        <div class="tile learner"><span class="avatar">AK</span><span>Learner</span></div>
      </div>
      <div class="toolbar">
        <span class="on"><svg viewBox="0 0 24 24"><path d="M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18z" /></svg></span>
        <span><svg viewBox="0 0 24 24"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m22 8-6 4 6 4z" /></svg></span>
        <span><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 19v3" /></svg></span>
        <span><svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z" /></svg></span>
        <span class="end"><svg viewBox="0 0 24 24"><path d="M3 14c5-5 13-5 18 0l-2.5 2.5-3-1.5v-2c-2-.7-5-.7-7 0v2l-3 1.5z" /></svg></span>
      </div>
    </div>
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
    .participants { position: absolute; top: 68px; right: 30px; width: 24%; display: grid; gap: 6px; }
    .tile { position: relative; width: 100%; aspect-ratio: 1.38; overflow: hidden; border: 2px solid var(--room); border-radius: 14px; box-shadow: 0 14px 30px -12px rgba(0, 0, 0, .5); }
    .tile > span:last-child { position: absolute; left: 8px; bottom: 7px; padding: 3px 8px; border-radius: 999px; background: rgba(15, 26, 29, .68); color: #fff; font-size: 11px; font-weight: 600; }
    .tile img { width: 100%; height: 100%; object-fit: cover; }
    .teacher { box-shadow: 0 0 0 3px #0b7973, 0 14px 30px -12px rgba(0, 0, 0, .5); }
    .learner { display: grid; grid-template-rows: minmax(0, 1fr) auto; place-items: center; gap: 3px; padding: 4px; background: linear-gradient(135deg, #ffb48a, #ff9760); }
    .tile.learner > span:last-child { position: static; padding: 0; line-height: 1.15; background: transparent; color: #522711; }
    .avatar { display: grid; place-items: center; height: 100%; max-height: 44px; aspect-ratio: 1; border-radius: 50%; background: rgba(255, 255, 255, .92); color: #a2451e; font-size: 16px; font-weight: 700; }
    .toolbar { position: absolute; left: 50%; bottom: 16px; display: flex; flex-wrap: nowrap; width: max-content; gap: 6px; padding: 6px; border: 1px solid rgba(255, 255, 255, .1); border-radius: 999px; background: rgba(255, 255, 255, .07); transform: translateX(-50%); }
    .toolbar span { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; color: #cfe0e2; }
    .toolbar .on { background: #0b7973; color: #fff; }
    .toolbar .end { width: 52px; border-radius: 999px; background: #d9484d; color: #fff; }
    .toolbar svg, .float .icon svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .cursor { fill: #ff9760; stroke: #fff; stroke-width: 2; stroke-linejoin: round; transform: translate(358px, 344px); }
    .float { position: absolute; z-index: 2; display: flex; align-items: center; gap: 10px; padding: 10px 14px 10px 10px; border: 1px solid var(--line); border-radius: 16px; background: var(--panel); color: var(--text); box-shadow: 0 20px 40px -18px rgba(10, 20, 24, .45); font-size: 13px; line-height: 1.3; }
    .float b { display: block; font-size: 13.5px; }
    .float small { color: var(--muted); font-size: 12.5px; }
    .float .icon { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 11px; }
    .amber { color: var(--home-amber-ink); background: light-dark(#fff3c9, #4a3d1d); } .teal { background: var(--accent-soft); color: var(--accent-strong); }
    .prompt {
      position: absolute;
      inset: auto 0 calc(100% + 8px) 1%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .question { position: relative; flex: none; max-width: 100%; }
    .fractions { width: 47%; min-width: 0; opacity: .77; }
    .fractions .fill-teal { fill: color-mix(in srgb, var(--board-teal) 32%, transparent); }
    .fractions .fill-coral { fill: color-mix(in srgb, var(--board-coral) 64%, transparent); }
    .saved { right: 2%; top: calc(94% + 12px); }

    @media (prefers-reduced-motion: no-preference) {
      .draw { stroke-dasharray: var(--len); stroke-dashoffset: var(--len); animation: draw .9s var(--ease) var(--delay) forwards; }
      .appear { opacity: 0; animation: appear .6s var(--ease) var(--delay) forwards; }
      .float { opacity: 0; animation: float-in .8s var(--ease) var(--delay) forwards; }
      .cursor { animation: cursor 4.6s ease-in-out backwards; }
      .room { animation: room-in 1s var(--ease) both; }
      :host(.reveal-pending) :is(.room, .cursor, .draw, .appear, .float) { animation-play-state: paused; }
    }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    @keyframes appear { to { opacity: 1; } }
    @keyframes float-in { from { opacity: 0; transform: translateY(14px) scale(.96); } to { opacity: 1; transform: none; } }
    @keyframes room-in { from { opacity: 0; transform: translateY(18px); } }
    /* In board coordinates, point to each fraction, then the equivalent pieces. */
    @keyframes cursor {
      0%, 15% { transform: translate(82px, 90px); }
      28%, 36% { transform: translate(214px, 90px); }
      49%, 63% { transform: translate(362px, 112px); }
      72% { transform: translate(211px, 245px); }
      81% { transform: translate(285px, 301px); }
      90% { transform: translate(150px, 352px); }
      100% { transform: translate(358px, 344px); }
    }
    @media (max-width: 1100px) {
      .fractions { display: none; }
      .prompt { inset: auto 1% -20px 2%; }
      .saved { top: auto; bottom: -20px; }
      .room { bottom: 46px; }
    }
    @media (max-width: 620px) {
      :host { aspect-ratio: .98; }
      .room { inset: 0 0 43px; }
      .board { inset: 56px 10px 66px; }
      .participants { top: 62px; right: 18px; width: 26%; }
      .avatar { font-size: 13px; }
      .toolbar span { width: 32px; height: 32px; }
      .toolbar .end { width: 44px; }
      .prompt { bottom: -12px; }
      .question { padding: 7px 10px; }
      .fractions { display: block; max-width: 148px; }
      .saved { display: none; }
    }
    @media (max-width: 375px) {
      .chrome { padding-inline: 10px; gap: 4px; }
      .chrome i { width: 7px; height: 7px; }
      .title { margin-left: 5px; }
      .tile > span:last-child { left: 4px; bottom: 4px; padding: 2px 5px; }
      .fractions { display: none; }
    }
    @media (forced-colors: active) { .room { border: 1px solid CanvasText; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroClassroom {}
