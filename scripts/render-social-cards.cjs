// Regenerate the three static link previews with node scripts/render-social-cards.cjs.
// The layout uses only the portal's bundled artwork and fonts.
const { chromium } = require('playwright');
const path = require('node:path');
const { readFileSync } = require('node:fs');

const frontend = path.resolve(__dirname, '../apps/frontend');
const brand = path.join(frontend, 'src/assets/brand');
const img = (file, type) => 'data:' + type + ';base64,' + readFileSync(path.join(frontend, file)).toString('base64');
const font = file => img('public/assets/fonts/' + file + '.woff2', 'font/woff2');

const cards = {
  learning: ['Live online', 'learning', `
    <g transform="translate(230 199) rotate(-12)">
      <circle r="132" fill="#fffaf3"/>
      <path d="M0 0V-132A132 132 0 1 0 0 132Z" fill="#84d8c4"/>
      <path d="M0 0V132A132 132 0 0 0 132 0Z" fill="#ffa176"/>
      <path d="M0 -132V132M-132 0H132"/>
    </g>
    <path d="M350 76l18 -35M376 95l38 -21M390 127l37 -5M24 129Q39 96 92 99l-19 -18M92 99l-23 13" stroke="#ffbc52"/>
    <text x="230" y="430">½ + ¼ = ¾</text>`],
  teachers: ['Find your', 'teacher', `
    <path d="M84 313V93L378 313Z" fill="#84d8c4"/>
    <path d="M84 280h33v33M84 149q25 0 44 -23L84 93Z" fill="#ffa176"/>
    <path d="M336 143q-27 -75 -111 -79M245 46l-20 18 23 16" stroke="#ffbc52"/>
    <text x="46" y="225">3</text><text x="226" y="367">4</text><text x="250" y="183">5</text>
    <text x="230" y="443">3² + 4² = 5²</text>`],
  resources: ['Learning', 'guides', `
    <path d="M28 147Q133 117 230 174Q327 117 432 147V395Q338 366 230 417Q122 366 28 395Z" fill="#84d8c4"/>
    <path d="M44 118Q133 91 230 152Q327 91 416 118V368Q329 339 230 396Q130 339 44 368Z" fill="#fffaf3"/>
    <path d="M230 152V396M79 178Q133 167 191 201M79 226Q133 215 191 249M79 274Q107 265 142 277M268 251Q319 220 382 226M268 298Q319 267 348 272"/>
    <path d="M319 114Q344 106 373 109V205L345 185 319 211Z" fill="#ffa176"/>
    <path d="M230 82V26M190 89L159 45M270 89L301 45" stroke="#ffbc52"/>`]
};

async function render() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    for (const [key, [heading, accent, drawing]] of Object.entries(cards)) {
      await page.setContent(`<!doctype html><html lang="en"><style>
        @font-face{font-family:Newsreader;src:url(${font('newsreader/newsreader-latin-regular')})}
        @font-face{font-family:Italic;src:url(${font('newsreader/newsreader-latin-italic')})}
        body{margin:0;background:#fffaf3;color:#132f30;font:100px/.98 Newsreader}
        img{position:absolute;left:72px;top:72px;width:345px}
        h1{position:absolute;top:260px;left:74px;font:inherit;letter-spacing:-.045em;margin:0}
        em{font:100px/1 Italic;color:#007667}
        .board{position:absolute;inset:0 0 0 660px;background-color:#103f3b;background-image:linear-gradient(#ffffff0d 1px,transparent 1px),linear-gradient(90deg,#ffffff0d 1px,transparent 1px);background-size:40px 40px}
        svg{position:absolute;width:460px;left:40px;top:85px;fill:none;stroke:#103f3b;stroke-width:5;stroke-linejoin:round;stroke-linecap:round}
        text{font:58px Italic;fill:#fffaf3;stroke:none;text-anchor:middle}
        .line{top:476px;left:64px;width:303px;stroke:#ee793b}
      </style><img src="${img('src/assets/brand/sapiovian-lockup.png', 'image/png')}" alt="Sapiovian">
      <h1>${heading}<br><em>${accent}</em></h1>
      <svg class="line" viewBox="0 0 300 24"><path d="M8 19Q127 2 292 9"/></svg>
      <div class="board"><svg viewBox="0 0 460 470">${drawing}</svg></div></html>`);
      await page.evaluate(() => document.fonts.ready.then(() => document.images[0].decode()));
      await page.screenshot({ path: path.join(brand, 'share-' + key + '.png') });
    }
  } finally {
    await browser.close();
  }
}

render().catch(error => { console.error(error); process.exitCode = 1; });
