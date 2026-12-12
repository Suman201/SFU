'use strict';
// Exports every Sapiovian logo asset from one vector definition (the "Folded compass" mark):
// web symbol and lockups, favicons, the admin portal copies and the desktop app icons.
// Usage (from the repository root): npm run icons -w @native-sfu/desktop
// Rendering uses headless Chromium and never opens a window.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const resources = path.join(root, 'resources');
const brand = path.resolve(root, '../frontend/src/assets/brand');
const adminBrand = path.resolve(root, '../admin-portal/public/brand');
const artwork = JSON.parse(fs.readFileSync(path.join(brand, 'sapiovian-artwork.json'), 'utf8'));

// ---- The mark: four leaves at 90°, each folded into a light and a shadow side, with a guiding star.
const LEFT = 'M50 50 C35 43 33 21 50 4 Z';
const RIGHT = 'M50 4 C57 20 61 37 50 50 Z';
const STAR = 'M50 37 L53.2 46.8 L63 50 L53.2 53.2 L50 63 L46.8 53.2 L37 50 L46.8 46.8 Z';
const LEAVES = {
  light: [
    [0, ['#ffd877', '#ffb43f'], ['#f59d2e', '#e9862a']],
    [90, ['#ffa06a', '#f27a44'], ['#e35d2c', '#c8461f']],
    [180, ['#20a99d', '#14897f'], ['#0d6e67', '#06504b']],
    [270, ['#2fb8ab', '#169a8f'], ['#0f7c74', '#075c56']],
  ],
  // Lighter teal so the cool leaves stay visible on dark surfaces.
  dark: [
    [0, ['#ffd877', '#ffb43f'], ['#f59d2e', '#e9862a']],
    [90, ['#ffa06a', '#f27a44'], ['#e35d2c', '#c8461f']],
    [180, ['#3cc2b5', '#14897f'], ['#0d6e67', '#06504b']],
    [270, ['#5ad0c3', '#169a8f'], ['#0f7c74', '#075c56']],
  ],
};
function markBody(variant = 'light', prefix = 'sm') {
  const grad = (id, [a, b]) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  let defs = '';
  let body = '';
  LEAVES[variant].forEach(([angle, lightSide, shadowSide], i) => {
    defs += grad(`${prefix}l${i}`, lightSide) + grad(`${prefix}d${i}`, shadowSide);
    body += `<g transform="rotate(${angle} 50 50)"><path d="${LEFT}" fill="url(#${prefix}l${i})"/><path d="${RIGHT}" fill="url(#${prefix}d${i})"/></g>`;
  });
  return `<defs>${defs}</defs>${body}<path d="${STAR}" fill="#ffffff"/>`;
}
const markSvg = (variant, prefix) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${markBody(variant, prefix)}</svg>`;
// App icon: the mark on a deep ink tile (opaque, as iOS and the app stores require).
const appIcon = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs><linearGradient id="tile" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b3533"/><stop offset="1" stop-color="${artwork.tileColor}"/></linearGradient></defs>
  <rect x="64" y="64" width="896" height="896" rx="200" fill="url(#tile)"/>
  <svg x="208" y="208" width="608" height="608" viewBox="0 0 100 100">${markBody('dark', 'ai')}</svg>
</svg>`;

// ---- Wordmark and lockups: the handwritten name (Dancing Script) with the brush stroke
// beneath it in the leaf colours, as rendered by BrandLogo on the website.
const fontDir = path.resolve(root, '../frontend/public/assets/fonts');
const fontFace = (family, file, style, weight) =>
  `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(fontDir, file)).toString('base64')}) format('woff2')}`;
const fonts =
  fontFace('Newsreader', 'newsreader/newsreader-latin-italic.woff2', 'italic', 400) +
  fontFace('Dancing Script', 'dancing-script/dancing-script-latin-700.woff2', 'normal', 700);
const swoosh = (teal, id) =>
  `<svg viewBox="0 0 400 26" preserveAspectRatio="none" style="position:absolute;left:4%;bottom:0;width:100%;height:.2em;overflow:visible"><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="${teal}"/><stop offset=".55" stop-color="#f27a44"/><stop offset="1" stop-color="#ffb43f"/></linearGradient></defs><path d="M2 20 C 90 9 230 3 398 6 C 240 9 105 16 6 25 Q 0 24 2 20 Z" fill="url(#${id})"/></svg>`;
const wordmarkHtml = (ink, teal, size, id) =>
  `<span style="position:relative;display:inline-block;padding:0 .1em .14em 0;font-family:'Dancing Script';font-weight:700;font-size:${size}px;line-height:1.1;color:${ink}">${artwork.name}${swoosh(teal, id)}</span>`;
const lockupHtml = (variant) => {
  const dark = variant === 'dark';
  const ink = dark ? '#f2f6f5' : '#132826';
  const muted = dark ? '#b5c9cc' : '#52666b';
  const teal = dark ? '#3cc2b5' : '#14897f';
  // Same canvas as before (1736 x 468) with the symbol in the left 324 px,
  // so existing image sizes and the collapsed admin sidebar crop keep working.
  return `<div style="width:1736px;height:468px;display:flex;align-items:center;gap:52px;padding-left:4px">
    <div style="width:320px;height:320px;flex:none">${markSvg(variant, 'lk' + variant)}</div>
    <div style="display:grid;gap:26px;justify-items:start">${wordmarkHtml(ink, teal, 250, 'sw' + variant)}<span style="font-family:Newsreader;font-style:italic;font-size:62px;color:${muted};line-height:1">${artwork.tagline}</span></div></div>`;
};

(async () => {
  fs.mkdirSync(resources, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const render = async (content, width, height) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    try {
      await page.setContent(`<html><head><style>${fonts}html,body{margin:0;background:transparent}svg{display:block;width:100%;height:100%}</style></head><body>${content}</body></html>`);
      await page.evaluate(() => document.fonts.ready);
      return await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width, height } });
    } finally {
      await page.close();
    }
  };
  const png = new Map();
  const favicon = new Map();
  try {
    fs.writeFileSync(path.join(brand, 'sapiovian-mark.svg'), markSvg('light', 'sm') + '\n');
    fs.writeFileSync(path.join(brand, 'sapiovian-mark-dark.svg'), markSvg('dark', 'smd') + '\n');
    fs.mkdirSync(adminBrand, { recursive: true });
    fs.writeFileSync(path.join(adminBrand, 'sapiovian-mark.svg'), markSvg('light', 'sm') + '\n');
    fs.writeFileSync(path.join(brand, 'sapiovian-mark.png'), await render(markSvg('light', 'sm'), 512, 512));
    fs.writeFileSync(path.join(resources, 'icon.svg'), appIcon() + '\n');
    fs.writeFileSync(
      path.join(brand, 'sapiovian-wordmark.png'),
      await render(`<div style="height:312px;display:flex;align-items:center;padding-left:8px">${wordmarkHtml('#132826', '#14897f', 236, 'swwm')}</div>`, 1060, 312),
    );
    const lockup = await render(lockupHtml('light'), 1736, 468);
    const lockupDark = await render(lockupHtml('dark'), 1736, 468);
    for (const dir of [brand, adminBrand]) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'sapiovian-lockup.png'), lockup);
      fs.writeFileSync(path.join(dir, 'sapiovian-lockup-dark.png'), lockupDark);
    }
    fs.writeFileSync(path.join(brand, 'sapiovian-logo.png'), lockup);
    for (const size of [16, 24, 32, 48, 64, 128, 180, 256, 512, 1024]) png.set(size, await render(appIcon(), size, size));
    // Browser tabs use the bare symbol; it reads more clearly than the tile at 16-32 px.
    for (const size of [16, 32, 48, 64]) favicon.set(size, await render(markSvg('light', 'fv'), size, size));
  } finally {
    await browser.close();
  }
  for (const dir of [brand, adminBrand]) {
    fs.writeFileSync(path.join(dir, 'favicon-32.png'), favicon.get(32));
    fs.writeFileSync(path.join(dir, 'apple-touch-icon.png'), png.get(180));
  }
  fs.writeFileSync(path.join(resources, 'icon.png'), png.get(1024));
  const ico = (images, sizes) => {
    const header = Buffer.alloc(6);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(sizes.length, 4);
    const entries = [];
    let offset = 6 + 16 * sizes.length;
    for (const size of sizes) {
      const bytes = images.get(size), entry = Buffer.alloc(16);
      entry[0] = entry[1] = size === 256 ? 0 : size;
      entry.writeUInt16LE(1, 4);
      entry.writeUInt16LE(32, 6);
      entry.writeUInt32LE(bytes.length, 8);
      entry.writeUInt32LE(offset, 12);
      entries.push(entry);
      offset += bytes.length;
    }
    return Buffer.concat([header, ...entries, ...sizes.map((size) => images.get(size))]);
  };
  fs.writeFileSync(path.join(resources, 'icon.ico'), ico(png, [16, 24, 32, 48, 64, 128, 256]));
  fs.writeFileSync(path.join(brand, 'favicon.ico'), ico(favicon, [16, 32, 48, 64]));
  const types = [['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024], ['ic11', 32], ['ic12', 64]];
  const records = types.map(([type, size]) => {
    const bytes = png.get(size), record = Buffer.alloc(8);
    record.write(type, 0, 4, 'ascii');
    record.writeUInt32BE(bytes.length + 8, 4);
    return Buffer.concat([record, bytes]);
  });
  const total = records.reduce((sum, record) => sum + record.length, 8), icnsHeader = Buffer.alloc(8);
  icnsHeader.write('icns');
  icnsHeader.writeUInt32BE(total, 4);
  fs.writeFileSync(path.join(resources, 'icon.icns'), Buffer.concat([icnsHeader, ...records]));
  console.log('Generated the Sapiovian Folded compass logo, favicons and desktop icons.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
