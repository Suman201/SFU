import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type LessonScene = 'match' | 'lesson' | 'follow-up' | 'guides' | 'pricing' | 'support' | 'classroom';

/** Small margin illustrations. Each path is complete without animation or scripting. */
@Component({
  selector: 'sfu-lesson-sketch',
  host: { 'aria-hidden': 'true' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 360 126" focusable="false">
      @switch (scene()) {
        @case ('pricing') {
          <!-- Time, lesson price and receipt. -->
          <path class="guide" d="M15 96H344M89 9V116M258 8V115"/>
          <g transform="rotate(-8 181 62)">
            <path d="M42 62L86 23H191L202 29V96H86ZM66 63a6 6 0 1 1 12 0a6 6 0 1 1-12 0M141 63a23 23 0 1 1 46 0a23 23 0 1 1-46 0M164 48V63L175 69"/>
            <path class="accent" d="M74 61C37 47 16 79 52 83Q77 85 87 68M19 34l14 11M42 18l5 15"/>
          </g>
          <g transform="rotate(8 248 65)">
            <path d="M224 17H295V107L283 100 272 107 259 100 247 107 236 100 224 107ZM237 35H281M237 48H258M237 61H258M274 48H281M274 61H281"/>
            <path class="accent" d="M240 82Q257 77 280 79M305 39L317 25M308 54L332 51"/>
          </g>
        }
        @case ('support') {
          <path class="guide" d="M9 80C48 36 86 39 117 46M227 91Q284 99 345 49"/>
          <path d="M64 19Q119 14 179 21L177 73L112 76L89 94L92 76H62ZM126 54V51C126 47 136 47 135 39C134 29 116 29 116 40M126 62v1"/>
          <path class="accent" d="M190 44Q240 40 295 45L296 97L277 96L282 115L255 97H190ZM213 64H269M214 78H253M305 33L320 21M288 29L289 14M307 49L324 48"/>
        }
        @case ('classroom') {
          <path class="guide" d="M6 98H351M178 5V117"/>
          <path d="M92 94V23Q92 15 100 15H261Q269 15 269 23V94M70 95H292L281 106H80ZM115 75L136 36L173 75ZM128 75V64H115M199 41H245M199 56H231"/>
          <path class="accent" d="M131 40Q148 25 154 45M113 84Q143 79 176 82M187 68L201 81 222 58M63 22L77 34M54 46L72 49M282 37L303 19M284 52L314 49"/>
        }
        @case ('match') {
          <!-- Two paths meeting at the compass. -->
          <path class="guide" d="M13 95Q168-23 343 68M81 23v79M281 18v83"/>
          <path data-trace pathLength="1" d="M10 91C70 93 56 23 93 30S85 82 71 68C57 51 121 44 162 61"/>
          <path class="accent" data-trace pathLength="1" d="M348 30C297 19 260 109 235 92S237 51 257 64C273 76 230 96 198 67"/>
          <g class="compass" transform="translate(180 64) rotate(-10)">
            <path d="M0 -23Q2 -3 23 0Q3 3 0 23Q-3 3 -23 0Q-3 -3 0 -23Z"/>
            <circle class="guide" r="32"/>
          </g>
        }
        @case ('lesson') {
          <!-- A tangled question resolves into a single line and a light bulb. -->
          <path class="guide" d="M8 64H348M65 15v96M277 8v108"/>
          <path data-trace pathLength="1" d="M6 75C45 82 118 40 85 25C52 8 34 97 70 95C115 92 109 25 47 41C-2 57 97 111 110 63C123 7 42 59 68 72C94 87 118 16 147 46S180 95 205 71Q226 50 246 63"/>
          <path class="accent" data-trace pathLength="1" d="M267 83C266 66 244 59 255 38C264 20 294 20 303 40C311 61 289 69 289 83ZM270 91L287 90M274 99L283 98M278 82V60L270 53M278 60L286 51"/>
          <path class="accent" d="M278 16V5M247 25L238 15M310 27L321 16M319 48L334 45M316 68L329 73"/>
        }
        @case ('follow-up') {
          <!-- Class notes, a private question, then another lesson. -->
          <g transform="rotate(-9 46 67)">
            <path data-trace pathLength="1" d="M20 31H64Q69 31 69 36V94H20ZM31 31V94M15 45H24M15 60H24M15 75H24"/>
            <path class="accent" d="M40 49H59M40 60H55M40 71H50"/>
          </g>
          <path class="guide" d="M80 71Q110 86 139 53M221 48Q244 92 280 73"/>
          <path data-trace pathLength="1" d="M157 23H204Q214 23 214 33V60Q214 70 204 70H177L158 84L161 70H156Q146 70 146 60V34Q146 23 157 23Z"/>
          <path class="accent" d="M174 40C175 30 190 34 186 42Q184 45 180 47V50M180 58V59"/>
          <g transform="rotate(8 313 69)">
            <path data-trace pathLength="1" d="M293 46H336Q342 46 342 53V95Q342 99 336 99H293Q287 99 287 94V51Q287 46 293 46ZM287 62H342M300 39V52M329 39V52"/>
            <path class="accent" data-trace pathLength="1" d="M305 80L312 86L326 71"/>
          </g>
        }
        @case ('guides') {
          <!-- A bookmark leads back into an open book. -->
          <path class="guide" d="M6 96H352"/>
          <path data-trace pathLength="1" d="M8 87C63 89 105 8 116 36C127 65 75 70 90 45Q103 24 150 55"/>
          <g transform="rotate(-7 219 70)">
            <path data-trace pathLength="1" d="M220 101Q197 86 158 89L159 29Q196 25 220 41Q239 27 278 30L279 89Q243 86 220 101ZM220 41V101M151 37L150 97Q192 94 219 108Q253 93 288 98L286 37"/>
            <path class="accent" data-trace pathLength="1" d="M238 34V69L247 61L255 67L254 31M172 47Q189 45 205 53M172 59Q190 57 202 64"/>
          </g>
          <path class="accent" d="M290 18L301 6M302 28L319 23M305 40L316 44"/>
        }
      }
    </svg>
  `,
  styles: [`
    :host {
      display: flex;
      align-self: center;
      justify-content: center;
      flex: 1 1 0;
      min-width: 0;
      height: 0;
      align-items: center;
      color: var(--accent-strong);
      pointer-events: none;
      user-select: none;
    }
    svg {
      width: min(100%, 308px);
      flex: none;
      fill: none;
      stroke: currentColor;
      stroke-width: 2.4;
      stroke-linecap: round;
      stroke-linejoin: round;
      opacity: .68;
    }
    .guide { stroke-dasharray: 2 7; stroke-width: 1.8; opacity: .55; }
    .accent { stroke: var(--brand-orange); stroke-width: 3; }
    .compass path { fill: currentColor; stroke: none; }
    :host([scene="lesson"]) svg { width: min(100%, 405px); }
    :host([scene="lesson"]) .accent { stroke: var(--brand-amber); }

    /* Use the section margin on narrow layouts, never the space needed by the text. */
    @media (max-width: 1080px) {
      :host { position: absolute; right: 0; top: -36px; width: 146px; }
      :host([scene="lesson"]) { top: -28px; width: 124px; }
      svg { stroke-width: 3.2; }
    }
    :host(.page-sketch) {
      position: relative;
      inset: auto;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      height: auto;
      width: 100%;
      color: var(--accent-strong);
    }
    :host(.page-sketch) svg { width: 100%; opacity: 1; stroke-width: 2.4; }
    :host(.page-sketch) .accent { stroke: light-dark(#bd5624, #ffae85); }
    @media (prefers-reduced-motion: no-preference) {
      :host(.page-sketch) svg { animation: sketch-in .65s cubic-bezier(.22,1,.36,1) backwards; }
    }
    @keyframes sketch-in { from { transform: translateY(6px); opacity: 0; } }
    @media (forced-colors: active), print { :host { display: none; } }
  `],
})
export class LessonSketch {
  readonly scene = input.required<LessonScene>();
}
