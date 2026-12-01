/** Original, code-defined geometry shared by the picker, canvas and PDF exporter. */
export const SHAPE_LIBRARY = [
  { id: 'rectangle', label: 'Rectangle', category: 'Basic', keywords: 'box process flowchart' },
  { id: 'square', label: 'Square', category: 'Basic', keywords: 'box equal' },
  { id: 'rounded-rect', label: 'Rounded Box', category: 'Basic', keywords: 'rectangle process' },
  { id: 'ellipse', label: 'Ellipse', category: 'Basic', keywords: 'oval' },
  { id: 'circle-shape', label: 'Circle', category: 'Basic', keywords: 'round equal' },
  { id: 'triangle', label: 'Triangle', category: 'Basic', keywords: 'three polygon' },
  { id: 'right-triangle', label: 'Right triangle', category: 'Basic', keywords: 'geometry angle' },
  { id: 'diamond', label: 'Diamond', category: 'Basic', keywords: 'decision rhombus flowchart' },
  { id: 'pentagon', label: 'Pentagon', category: 'Basic', keywords: 'five polygon' },
  { id: 'hexagon', label: 'Hexagon', category: 'Basic', keywords: 'six polygon' },
  { id: 'octagon', label: 'Octagon', category: 'Basic', keywords: 'eight polygon stop' },
  { id: 'trapezoid', label: 'Trapezoid', category: 'Basic', keywords: 'trapezium quadrilateral' },
  { id: 'parallelogram', label: 'Parallelogram', category: 'Basic', keywords: 'data input output flowchart' },
  { id: 'star', label: 'Star', category: 'Basic', keywords: 'five reward' },
  { id: 'star-six', label: 'Six-point star', category: 'Basic', keywords: 'six geometry' },
  { id: 'star-eight', label: 'Eight-point star', category: 'Basic', keywords: 'eight burst' },
  { id: 'heart', label: 'Heart', category: 'Basic', keywords: 'love favourite' },
  { id: 'plus', label: 'Plus', category: 'Basic', keywords: 'cross add maths' },
  { id: 'lightning', label: 'Lightning', category: 'Basic', keywords: 'bolt electricity' },
  { id: 'line', label: 'Line', category: 'Lines & arrows', keywords: 'straight divider' },
  { id: 'arrow', label: 'Arrow', category: 'Lines & arrows', keywords: 'straight direction' },
  { id: 'double-arrow', label: 'Double arrow', category: 'Lines & arrows', keywords: 'two way bidirectional' },
  { id: 'connector', label: 'Connector', category: 'Lines & arrows', keywords: 'straight attached link connection' },
  { id: 'elbow-connector', label: 'Elbow connector', category: 'Lines & arrows', keywords: 'right angle attached link connection' },
  { id: 'curved-connector', label: 'Curved connector', category: 'Lines & arrows', keywords: 'curve attached link connection' },
  { id: 'arrow-right', label: 'Right block arrow', category: 'Lines & arrows', keywords: 'filled direction' },
  { id: 'arrow-left', label: 'Left block arrow', category: 'Lines & arrows', keywords: 'filled direction' },
  { id: 'arrow-up', label: 'Up block arrow', category: 'Lines & arrows', keywords: 'filled direction' },
  { id: 'arrow-down', label: 'Down block arrow', category: 'Lines & arrows', keywords: 'filled direction' },
  { id: 'arrow-both', label: 'Two-way block arrow', category: 'Lines & arrows', keywords: 'filled left right' },
  { id: 'chevron', label: 'Chevron', category: 'Lines & arrows', keywords: 'direction step' },
  { id: 'speech-bubble', label: 'Speech bubble', category: 'Callouts', keywords: 'quote comment callout' },
  { id: 'thought-bubble', label: 'Thought bubble', category: 'Callouts', keywords: 'quote idea thinking callout' },
  { id: 'cloud', label: 'Cloud', category: 'Callouts', keywords: 'idea network callout' },
  { id: 'callout', label: 'Callout', category: 'Callouts', keywords: 'annotation note pointer quote' },
  { id: 'capsule', label: 'Start / end', category: 'Flowchart', keywords: 'terminator capsule pill rounded' },
  { id: 'document', label: 'Document', category: 'Flowchart', keywords: 'paper report' },
  { id: 'documents', label: 'Multiple documents', category: 'Flowchart', keywords: 'paper stack reports' },
  { id: 'database', label: 'Database', category: 'Flowchart', keywords: 'cylinder storage' },
  { id: 'predefined-process', label: 'Predefined process', category: 'Flowchart', keywords: 'subprocess function' },
  { id: 'manual-input', label: 'Manual input', category: 'Flowchart', keywords: 'keyboard data' },
  { id: 'manual-operation', label: 'Manual operation', category: 'Flowchart', keywords: 'trapezoid task' },
  { id: 'preparation', label: 'Preparation', category: 'Flowchart', keywords: 'hexagon initialization' },
  { id: 'delay', label: 'Delay', category: 'Flowchart', keywords: 'wait D' },
  { id: 'display', label: 'Display', category: 'Flowchart', keywords: 'screen output' },
  { id: 'stored-data', label: 'Stored data', category: 'Flowchart', keywords: 'storage data' },
  { id: 'off-page', label: 'Off-page reference', category: 'Flowchart', keywords: 'connector pentagon continuation' },
  { id: 'merge', label: 'Merge', category: 'Flowchart', keywords: 'inverted triangle combine' },
  { id: 'square-bracket-left', label: 'Left square bracket', category: 'Brackets', keywords: 'group maths interval' },
  { id: 'square-bracket-right', label: 'Right square bracket', category: 'Brackets', keywords: 'group maths interval' },
  { id: 'brace-left', label: 'Left brace', category: 'Brackets', keywords: 'curly bracket group maths' },
  { id: 'brace-right', label: 'Right brace', category: 'Brackets', keywords: 'curly bracket group maths' },
  { id: 'parenthesis-left', label: 'Left parenthesis', category: 'Brackets', keywords: 'round bracket maths' },
  { id: 'parenthesis-right', label: 'Right parenthesis', category: 'Brackets', keywords: 'round bracket maths' },
] as const;

export type ShapeId = typeof SHAPE_LIBRARY[number]['id'];
export type ShapeCategory = typeof SHAPE_LIBRARY[number]['category'];
export type ShapeBorder = 'solid' | 'dashed' | 'dotted';
export interface ShapePoint { x: number; y: number; }
export interface ShapePathCommand { op: 'M' | 'L' | 'C' | 'Z'; values: number[]; }
export interface ShapeBinding { elementId: string; side: 'top' | 'right' | 'bottom' | 'left'; }
export const SHAPE_CATEGORIES: ShapeCategory[] = ['Basic', 'Lines & arrows', 'Callouts', 'Flowchart', 'Brackets'];
const ids = new Set<string>(SHAPE_LIBRARY.map(shape => shape.id));
export function isShapeId(id: string): id is ShapeId { return ids.has(id); }
export function shapeLabel(id: ShapeId): string { return SHAPE_LIBRARY.find(shape => shape.id === id)?.label ?? 'Shape'; }
export function isConnector(id: ShapeId): boolean { return id === 'connector' || id === 'elbow-connector' || id === 'curved-connector'; }
export function isLinearShape(id: ShapeId): boolean { return id === 'line' || id === 'arrow' || id === 'double-arrow' || isConnector(id); }
export function isFillableShapeId(id: ShapeId): boolean { return !isLinearShape(id) && SHAPE_LIBRARY.find(shape => shape.id === id)?.category !== 'Brackets'; }
export function defaultShapeSize(id: ShapeId): { width: number; height: number } {
  if (SHAPE_LIBRARY.find(shape => shape.id === id)?.category === 'Brackets') return { width: 36, height: 150 };
  if (id === 'square' || id === 'circle-shape') return { width: 120, height: 120 };
  return { width: 160, height: isLinearShape(id) ? 60 : 110 };
}
const m = (x: number, y: number): ShapePathCommand => ({ op: 'M', values: [x, y] });
const l = (x: number, y: number): ShapePathCommand => ({ op: 'L', values: [x, y] });
const c = (...values: number[]): ShapePathCommand => ({ op: 'C', values });
const z = (): ShapePathCommand => ({ op: 'Z', values: [] });
const poly = (points: number[][]): ShapePathCommand[] => [m(points[0]![0]!, points[0]![1]!), ...points.slice(1).map(p => l(p[0]!, p[1]!)), z()];
function ellipse(cx = 50, cy = 50, rx = 50, ry = 50): ShapePathCommand[] {
  const k = 0.5522847498;
  return [m(cx + rx, cy), c(cx + rx, cy + ry*k, cx + rx*k, cy + ry, cx, cy + ry), c(cx - rx*k, cy + ry, cx - rx, cy + ry*k, cx - rx, cy), c(cx-rx, cy-ry*k, cx-rx*k, cy-ry, cx, cy-ry), c(cx+rx*k, cy-ry, cx+rx, cy-ry*k, cx+rx, cy), z()];
}
function regular(sides: number, star = false): ShapePathCommand[] {
  return poly(Array.from({ length: star ? sides*2 : sides }, (_, i) => {
    const angle = -Math.PI/2 + i*Math.PI*2/(star ? sides*2 : sides);
    const radius = star && i%2 ? 22.5 : 50;
    return [50 + Math.cos(angle)*radius, 50 + Math.sin(angle)*radius];
  }));
}
function rounded(rx: number, ry: number): ShapePathCommand[] {
  const k = 0.5522847498;
  return [m(rx,0),l(100-rx,0),c(100-rx+rx*k,0,100,ry-ry*k,100,ry),l(100,100-ry),c(100,100-ry+ry*k,100-rx+rx*k,100,100-rx,100),l(rx,100),c(rx-rx*k,100,0,100-ry+ry*k,0,100-ry),l(0,ry),c(0,ry-ry*k,rx-rx*k,0,rx,0),z()];
}
function basicPath(id: ShapeId, width: number, height: number, radius?: number): ShapePathCommand[] {
  switch (id) {
    case 'rectangle': case 'square': return poly([[0,0],[100,0],[100,100],[0,100]]);
    case 'rounded-rect': { const r = Math.min(radius ?? Math.min(18,width*.2,height*.2),width/2,height/2); return rounded(Math.min(50,r/width*100),Math.min(50,r/height*100)); }
    case 'capsule': return rounded(50,50);
    case 'ellipse': case 'circle-shape': return ellipse();
    case 'triangle': return poly([[50,0],[100,100],[0,100]]);
    case 'right-triangle': return poly([[0,0],[100,100],[0,100]]);
    case 'diamond': return poly([[50,0],[100,50],[50,100],[0,50]]);
    case 'pentagon': return regular(5);
    case 'hexagon': return regular(6);
    case 'octagon': return regular(8);
    case 'star': return regular(5,true);
    case 'star-six': return regular(6,true);
    case 'star-eight': return regular(8,true);
    case 'trapezoid': return poly([[22,0],[78,0],[100,100],[0,100]]);
    case 'parallelogram': return poly([[22,0],[100,0],[78,100],[0,100]]);
    case 'heart': return [m(50,95),c(5,65,-10,25,10,10),c(28,-4,45,8,50,22),c(55,8,72,-4,90,10),c(110,25,95,65,50,95),z()];
    case 'plus': return poly([[34,0],[66,0],[66,34],[100,34],[100,66],[66,66],[66,100],[34,100],[34,66],[0,66],[0,34],[34,34]]);
    case 'lightning': return poly([[55,0],[12,56],[43,56],[32,100],[88,40],[57,40],[70,0]]);
    case 'arrow-right': return poly([[0,30],[62,30],[62,0],[100,50],[62,100],[62,70],[0,70]]);
    case 'arrow-left': return poly([[100,30],[38,30],[38,0],[0,50],[38,100],[38,70],[100,70]]);
    case 'arrow-up': return poly([[30,100],[30,38],[0,38],[50,0],[100,38],[70,38],[70,100]]);
    case 'arrow-down': return poly([[30,0],[30,62],[0,62],[50,100],[100,62],[70,62],[70,0]]);
    case 'arrow-both': return poly([[0,50],[28,0],[28,30],[72,30],[72,0],[100,50],[72,100],[72,70],[28,70],[28,100]]);
    case 'chevron': return poly([[0,0],[65,0],[100,50],[65,100],[0,100],[35,50]]);
    case 'speech-bubble': return [m(10,0),l(90,0),c(96,0,100,4,100,10),l(100,65),c(100,72,96,76,90,76),l(40,76),l(18,100),l(23,76),l(10,76),c(4,76,0,72,0,65),l(0,10),c(0,4,4,0,10,0),z()];
    case 'callout': return poly([[0,0],[100,0],[100,75],[55,75],[12,100],[25,75],[0,75]]);
    case 'thought-bubble': return [...ellipse(50,38,50,36),...ellipse(22,83,9,7),...ellipse(9,96,4,3)];
    case 'cloud': return [m(18,80),c(-5,80,-5,45,15,40),c(5,15,33,2,48,18),c(61,-2,92,10,86,33),c(107,34,108,63,92,70),c(91,96,60,103,46,86),c(32,102,15,96,18,80),z()];
    case 'document': return [m(0,0),l(100,0),l(100,80),c(65,55,35,105,0,80),z()];
    case 'documents': return [...poly([[15,0],[100,0],[100,78],[90,78],[90,10],[15,10]]),...poly([[8,12],[88,12],[88,88],[78,88],[78,22],[8,22]]),m(0,24),l(76,24),l(76,88),c(50,70,26,108,0,88),z()];
    case 'database': return [m(0,15),c(0,-5,100,-5,100,15),l(100,85),c(100,105,0,105,0,85),z(),m(0,15),c(0,35,100,35,100,15)];
    case 'predefined-process': return [...poly([[0,0],[100,0],[100,100],[0,100]]),m(12,0),l(12,100),m(88,0),l(88,100)];
    case 'manual-input': return poly([[0,25],[100,0],[100,100],[0,100]]);
    case 'manual-operation': return poly([[0,0],[100,0],[78,100],[22,100]]);
    case 'preparation': return poly([[20,0],[80,0],[100,50],[80,100],[20,100],[0,50]]);
    case 'delay': return [m(0,0),l(50,0),c(116,0,116,100,50,100),l(0,100),z()];
    case 'display': return [m(20,0),l(75,0),c(108,0,108,100,75,100),l(20,100),l(0,50),z()];
    case 'stored-data': return [m(18,0),l(100,0),c(76,15,76,85,100,100),l(18,100),c(-6,85,-6,15,18,0),z()];
    case 'off-page': return poly([[0,0],[100,0],[100,65],[50,100],[0,65]]);
    case 'merge': return poly([[0,0],[100,0],[50,100]]);
    case 'square-bracket-left': return [m(100,0),l(0,0),l(0,100),l(100,100)];
    case 'square-bracket-right': return [m(0,0),l(100,0),l(100,100),l(0,100)];
    case 'brace-left': return [m(100,0),c(32,0,65,38,0,50),c(65,62,32,100,100,100)];
    case 'brace-right': return [m(0,0),c(68,0,35,38,100,50),c(35,62,68,100,0,100)];
    case 'parenthesis-left': return [m(100,0),c(0,10,0,90,100,100)];
    case 'parenthesis-right': return [m(0,0),c(100,10,100,90,0,100)];
    default: return [];
  }
}

/** Absolute canvas coordinates; cubic paths can also be emitted directly into PDF. */
export function shapePath(id: ShapeId, from: ShapePoint, to: ShapePoint, radius?: number, orientation: readonly number[] = [1,0,0,1]): ShapePathCommand[] {
  if (isLinearShape(id)) {
    if (id === 'elbow-connector') { const x=(from.x+to.x)/2,y=(from.y+to.y)/2; return Math.abs(to.x-from.x)>=Math.abs(to.y-from.y) ? [m(from.x,from.y),l(x,from.y),l(x,to.y),l(to.x,to.y)] : [m(from.x,from.y),l(from.x,y),l(to.x,y),l(to.x,to.y)]; }
    if (id === 'curved-connector') { const x=(from.x+to.x)/2,y=(from.y+to.y)/2; return Math.abs(to.x-from.x)>=Math.abs(to.y-from.y) ? [m(from.x,from.y),c(x,from.y,x,to.y,to.x,to.y)] : [m(from.x,from.y),c(from.x,y,to.x,y,to.x,to.y)]; }
    return [m(from.x,from.y),l(to.x,to.y)];
  }
  let dx = to.x-from.x, dy = to.y-from.y, x = from.x, y = from.y;
  // Preserve the circular five-point stars in existing saved boards.
  if (id === 'star') { const size = Math.min(Math.abs(dx),Math.abs(dy)); x += (dx-size*Math.sign(dx))/2; y += (dy-size*Math.sign(dy))/2; dx = size*Math.sign(dx); dy = size*Math.sign(dy); }
  const width=Math.max(1,Math.abs(dx)),height=Math.max(1,Math.abs(dy)),swapped=Math.abs(orientation[0]!)<.5;
  return basicPath(id,swapped ? height : width,swapped ? width : height,radius).map(command => {
    const values:number[]=[];
    for(let i=0;i<command.values.length;i+=2) {
      const u=command.values[i]!/100-.5,v=command.values[i+1]!/100-.5;
      values.push(x+(.5+orientation[0]!*u+orientation[2]!*v)*dx,y+(.5+orientation[1]!*u+orientation[3]!*v)*dy);
    }
    return {...command,values};
  });
}
const iconCache = new Map<ShapeId,string>();
export function shapeIcon(id: ShapeId): string {
  const cached = iconCache.get(id); if (cached) return cached;
  const path = shapePath(id,{x:3,y:3},{x:27,y:27});
  if (isLinearShape(id) && id !== 'line') {
    const angle = id === 'elbow-connector' || id === 'curved-connector' ? 0 : Math.PI/4;
    path.push(m(27-7*Math.cos(angle-Math.PI/6),27-7*Math.sin(angle-Math.PI/6)),l(27,27),l(27-7*Math.cos(angle+Math.PI/6),27-7*Math.sin(angle+Math.PI/6)));
    if (id === 'double-arrow') path.push(m(3,10),l(3,3),l(10,3));
  }
  const icon = path.map(command => command.op + command.values.map(v => Number(v.toFixed(2))).join(' ')).join(' ');
  iconCache.set(id,icon); return icon;
}
export function traceShapePath(context: CanvasRenderingContext2D, commands: ShapePathCommand[]): void {
  for (const command of commands) {
    const v = command.values;
    if (command.op === 'M') context.moveTo(v[0]!,v[1]!);
    else if (command.op === 'L') context.lineTo(v[0]!,v[1]!);
    else if (command.op === 'C') context.bezierCurveTo(v[0]!,v[1]!,v[2]!,v[3]!,v[4]!,v[5]!);
    else context.closePath();
  }
}
export function shapePdfPath(commands: ShapePathCommand[], pageHeight: number): string {
  return commands.map(command => command.op === 'Z' ? 'h' : `${command.values.map((v,i) => Number((i%2 ? pageHeight-v : v).toFixed(3))).join(' ')} ${command.op === 'M' ? 'm' : command.op === 'L' ? 'l' : 'c'}`).join('\n');
}
