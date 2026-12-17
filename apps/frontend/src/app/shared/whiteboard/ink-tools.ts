// Compare resampled paths in both directions. Stroke order and pen speed do not affect the result.
type Point = { x: number; y: number };
type Path = readonly Point[];
type Ink = readonly Path[];
type Shape = 'line' | 'rectangle' | 'diamond' | 'triangle' | 'ellipse';
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function bounds(ink: Ink) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const path of ink) for (const { x, y } of path) {
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function sample(ink: Ink, size = 28) {
  const box = bounds(ink);
  const scale = Math.max(box.width, box.height, 1);
  const project = (p: Point) => ({
    x: (p.x - box.left - box.width / 2) / Math.max(scale * .24, box.width),
    y: (p.y - box.top - box.height / 2) / Math.max(scale * .24, box.height)
  });
  const points: Point[] = [];
  for (const stroke of ink) {
    if (!stroke.length) continue;
    const path = stroke.map(project);
    let length = 0;
    const lengths = path.map((p, i) => length += i ? distance(p, path[i - 1]!) : 0);
    const count = length ? Math.max(3, Math.ceil(size / ink.length)) : 1;
    points.push(path[0]!);
    for (let i = 1, j = 1; i < count; i++) {
      const at = length * (i / (count - 1));
      while (j < lengths.length - 1 && lengths[j]! < at) j++;
      const a = path[j - 1]!, b = path[j]!;
      const ratio = (at - lengths[j - 1]!) / (lengths[j]! - lengths[j - 1]! || 1);
      points.push({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio });
    }
  }
  return { points, aspect: box.width / (box.width + box.height || 1) };
}

function nearest(a: Path, b: Path) {
  let total = 0;
  for (const p of a) {
    let best = Infinity;
    for (const q of b) best = Math.min(best, (p.x - q.x) ** 2 + (p.y - q.y) ** 2);
    total += best;
  }
  return Math.sqrt(total / a.length);
}

const decode = (str: string) => str.split(' ').map(line =>
  Array.from(line.matchAll(/(\d)(\d)/g), m => ({ x: Number(m[1]), y: Number(m[2]) })));
const shapes = [
  ['rectangle', '0080880800'], ['triangle', '40088840'], ['diamond', '4084480440'],
  ['ellipse', '4060718284867768482817060402112040']
] as const;
const contours = shapes.map(([shape, code]) => ({ shape, outline: sample(decode(code), 48).points }));

export function recognizeShape(path: Path): { shape: Shape; from: Point; to: Point } | null {
  if (path.length < 2) return null;
  const { left, top, right, bottom, width, height } = bounds([path]);
  const from = { ...path[0]! }, to = { ...path[path.length - 1]! };
  const span = Math.hypot(width, height);
  if (span < 30) return null;
  const length = path.reduce((n, p, i) => n + (i ? distance(p, path[i - 1]!) : 0), 0);
  if (distance(from, to) > .94 * span && length < 1.18 * span) {
    const dx = to.x - from.x, dy = to.y - from.y;
    if (path.some(p => Math.abs((p.x - from.x) * dy - (p.y - from.y) * dx) > .059 * span ** 2)) return null;
    if (Math.abs(dy) < .09 * span) from.y = to.y = (from.y + to.y) / 2;
    if (Math.abs(dx) < .09 * span) from.x = to.x = (from.x + to.x) / 2;
    return { shape: 'line', from, to };
  }
  if (Math.min(width, height) < 14 || distance(from, to) > .23 * span || length > 2.45 * (width + height)) return null;
  const trace = sample([[...path, from]], 48).points;
  let score = .083;
  let winner: Shape | undefined;
  for (const { shape, outline } of contours) {
    const error = Math.max(nearest(trace, outline), nearest(outline, trace));
    if (error < score) { score = error; winner = shape; }
  }
  return winner ? { shape: winner, from: { x: left, y: top }, to: { x: right, y: bottom } } : null;
}

// Compact centreline templates for printed Latin letters and school arithmetic.
// A space starts a new pen stroke. Every pair of digits is one (x,y) coordinate.
const alphabet: Record<string, string[]> = {
  A: ['084088 2464'], B: ['08006081826404 046486786808'], C: ['8160200206286887'],
  D: ['08005082865808'], E: ['80000888 0464'], F: ['080080 0464'], G: ['81602002062868878454'],
  H: ['0008 8088 0484'], I: ['0080 4048 0888'], J: ['8086682806'], K: ['0008 800488'],
  L: ['000888'], M: ['0800458088'], N: ['08008880'], O: ['4060818686682806022040'],
  P: ['08006081826404'], Q: ['40608186682806022040 5588'], R: ['08006081826404 4488'],
  S: ['816020020334648687682807'], T: ['0080 4048'], U: ['000628688680'], V: ['004880'],
  W: ['0028446880'], X: ['0088 8008'], Y: ['004480 4448'], Z: ['00800888'],
  a: ['8474240628688488'], b: ['0008 04246486682806'], c: ['83632305286887'],
  d: ['8088 84240406286884'], e: ['04848260200206286887'], f: ['8181503848 0373'],
  g: ['827020026484 8086682807'], h: ['0008 0424648688'], i: ['4040 4348'],
  j: ['8080 83864807'], k: ['0008 830588'], l: ['202658'], m: ['030805236448 45638588'],
  n: ['03080423648588'], o: ['42628486682806042242'], p: ['0008 002060826404'],
  q: ['8088 804000026484'], r: ['0008042170'], s: ['816020026486682807'], t: ['40465887 0383'],
  u: ['00062868848088'], v: ['034883'], w: ['0328456883'], x: ['0388 8308'], y: ['004580 804508'], z: ['03830888'],
  '0': ['40608186682806022040','206082866828060220 0870'], '1': ['4048','024048','024048 0888'],
  '2': ['02206082830888','0120608182340888'], '3': ['00804484866808','0120608264246486682807'],
  '4': ['600484 6068','000484 6068'], '5': ['800003638486682807'],
  '6': ['7060200206286886642405'], '7': ['008028','008028 2474'], '8': ['446481602002244464866828062444'],
  '9': ['846828060220608288','84642402206082866828'],
  '+': ['0484 4048'], '-': ['0484'], '=': ['0282 0686'], '/': ['8008'], '×': ['0088 8008'],
  '÷': ['4040 0484 4848'], '(': ['8022042688'], ')': ['0062846608'], '?': ['02206082644445 4848']
};

const glyphs = Object.entries(alphabet).flatMap(([symbol, codes]) =>
  codes.map(code => ({ symbol, ...sample(decode(code)) })));

function classify(ink: Ink, math: boolean) {
  const shape = sample(ink);
  let best = .225, result = '?';
  for (const glyph of glyphs) {
    if (math && ['O', 'o', 'I', 'l', 'X', 'x'].includes(glyph.symbol)) continue;
    if (!math && ['0', '×'].includes(glyph.symbol)) continue;
    const score = (nearest(shape.points, glyph.points) + nearest(glyph.points, shape.points)) / 2 +
      Math.abs(shape.aspect - glyph.aspect) * .23;
    if (score < best) { best = score; result = glyph.symbol; }
  }
  return result;
}

export function recognizeWriting(paths: Ink, math: boolean): string {
  const strokes = paths.filter(path => path.length).map(path => ({ path, ...bounds([path]) }));
  if (!strokes.length) return '';
  const heights = strokes.map(s => Math.max(s.height, s.width)).sort((a,b) => a - b);
  const em = Math.max(1, heights[Math.floor(heights.length * .7)]!);
  const lines: (typeof strokes)[] = [];
  for (const stroke of strokes.sort((a,b) => a.top - b.top)) {
    const line = lines.find(row => row.some(s => stroke.top <= s.bottom + em * .49));
    if (line) line.push(stroke); else lines.push([stroke]);
  }
  return lines.map(line => {
    let result = '', right = -Infinity;
    const group: Path[] = [];
    const flush = () => {
      if (!group.length) return;
      const box = bounds(group);
      result += Math.max(box.width, box.height) < .15 * em ? '.' : classify(group, math);
      group.length = 0;
    };
    for (const s of line.sort((a,b) => a.left - b.left)) {
      if (s.left > right + em * .035) {
        flush();
        if (result && s.left - right > em * .55) result += ' ';
      }
      right = Math.max(right, s.right);
      group.push(s.path);
    }
    flush();
    return result;
  }).join('\n');
}
