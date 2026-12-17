type Point = { x: number; y: number };
export interface Construction {
  kind: 'triangle' | 'circle';
  points: Point[];
}
export type StudioTool = 'math' | 'quiz' | 'library' | 'groups' | 'geometry';

export function construction(kind: Construction['kind']): Construction {
  return { kind, points: kind === 'circle' ? [{ x: 300, y: 170 }, { x: 420, y: 170 }] :
    [{ x: 100, y: 290 }, { x: 500, y: 290 }, { x: 260, y: 50 }] };
}
const distance = (a: Point,b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = 40;
const decimal = (n: number) => String(Number(n.toFixed(2)));

export function validConstruction(data: Construction): boolean {
  return !!data && ['circle','triangle'].includes(data.kind) && Array.isArray(data.points) &&
    data.points.length === (data.kind === 'circle' ? 2 : 3) &&
    data.points.every(p => p && Number.isFinite(p.x) && p.x >= 0 && p.x <= 600 && Number.isFinite(p.y) && p.y >= 0 && p.y <= 340);
}

export function moveVertex(data: Construction, index: number, target: Point): Construction {
  const points = data.points.map(p => ({ ...p }));
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
  const a = points[0]!, b = points[1]!;
  const r = data.kind === 'circle' ? distance(a,b) : 0;
  if (data.kind === 'circle' && index === 0) {
    const x = clamp(target.x, Math.ceil(18+r), Math.floor(582-r));
    const y = clamp(target.y, Math.ceil(18+r), Math.floor(322-r));
    points[1] = { x: b.x + x - a.x, y: b.y + y - a.y };
    points[0] = { x,y };
  } else if (data.kind === 'circle') {
    const length = distance(a,target);
    if (length < 12) return data;
    const ratio = Math.min(1,(Math.min(a.x,600-a.x,a.y,340-a.y)-18)/length);
    points[1] = { x: a.x + (target.x-a.x)*ratio, y: a.y + (target.y-a.y)*ratio };
  } else {
    const next = { x: clamp(target.x,22,578), y: clamp(target.y,22,318) };
    if (points.some((p,i) => i !== index && distance(p,next) < 15)) return data;
    points[index] = next;
  }
  return { ...data, points };
}

export function measurements(data: Construction): string[] {
  const p = data.points;
  const a = p[0]!, b = p[1]!;
  if (data.kind === 'circle') {
    const r = distance(a,b)/unit;
    return ['Radius ' + decimal(r), 'Diameter ' + decimal(2*r), 'Circumference ' + decimal(2*Math.PI*r),
      'Area ' + decimal(Math.PI*r*r) + ' u²'];
  }
  const c = p[2]!;
  const area = Math.abs((b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y)) / (2*unit*unit);
  const lengths = [distance(a,b),distance(b,c),distance(c,a)].map(d => d/unit);
  const angles = p.map((v,i) => {
    const n = p[(i+1)%3]!, m = p[(i+2)%3]!;
    const dot = (n.x-v.x)*(m.x-v.x) + (n.y-v.y)*(m.y-v.y);
    const cos = dot / (distance(v,n)*distance(v,m) || 1);
    return 'ABC'[i] + ' ' + decimal(Math.acos(Math.max(-1,Math.min(1,cos)))*180/Math.PI) + '°';
  });
  return [...lengths.map((d,i) => ['AB','BC','CA'][i] + ' ' + decimal(d)),
    'Perimeter ' + decimal(lengths.reduce((x,y) => x+y)), 'Area ' + decimal(area) + ' u²',
    ...(area ? angles : ['Collinear points'])];
}

export function drawConstruction(ctx: CanvasRenderingContext2D, data: Construction,
  box: {x:number;y:number;width:number;height:number}, color: string, handles = false): void {
  if (!validConstruction(data)) return;
  ctx.save();
  const scale = Math.min(box.width / 600,box.height / 420);
  ctx.translate(box.x + (box.width-600*scale)/2,box.y + (box.height-420*scale)/2);
  ctx.scale(scale,scale);
  ctx.fillStyle = '#f8fbfb';
  ctx.fillRect(0,0,600,420);
  ctx.strokeStyle = '#dce8e8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 20; x < 600; x += unit) { ctx.moveTo(x,0); ctx.lineTo(x,340); }
  for (let y = 10; y < 340; y += unit) { ctx.moveTo(0,y); ctx.lineTo(600,y); }
  ctx.stroke();
  const p = data.points, a = p[0]!, b = p[1]!;
  ctx.strokeStyle = color;
  ctx.fillStyle = '#0b79731a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (data.kind === 'circle') {
    ctx.arc(a.x,a.y,distance(a,b),0,Math.PI*2);
    ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y);
  } else {
    ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.lineTo(p[2]!.x,p[2]!.y); ctx.closePath();
  }
  ctx.fill(); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 16px sans-serif';
  p.forEach(({x,y},i) => {
    ctx.beginPath(); ctx.arc(x,y,handles ? 16 : 13,0,Math.PI*2);
    ctx.fillStyle = '#075e59'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText('ABC'.charAt(i),x,y);
  });
  ctx.fillStyle = '#203438';
  ctx.font = '600 17px sans-serif';
  const rows = measurements(data);
  const split = data.kind === 'triangle' ? 3 : 2;
  ctx.fillText(rows.slice(0,split).join('     ·     '),300,362,570);
  ctx.fillText(rows.slice(split).join('   ·   '),300,395,570);
  ctx.restore();
}
