import { recognizeShape, recognizeWriting } from './ink-tools';

const path = (coords: number[][]) => coords.map(([x, y]) => ({ x: x!, y: y! }));

describe('On-device ink recognition', () => {
  it('straightens near-horizontal and vertical lines without erasing intentional angles', () => {
    expect(recognizeShape(path([[10,10],[68,12],[165,15]]))).toEqual({
      shape: 'line', from: { x: 10, y: 12.5 }, to: { x: 165, y: 12.5 }
    });
    expect(recognizeShape(path([[10,10],[12,180]]))?.from.x).toBe(11);
    expect(recognizeShape(path([[10,10],[120,80]]))?.to.y).toBe(80);
  });

  it('matches uneven closed contours in either direction', () => {
    expect(recognizeShape(path([[220,0],[356,3],[354,100],[220,98],[221,0]]))?.shape).toBe('rectangle');
    expect(recognizeShape(path([[5,84],[50,0],[100,84],[6,83]]).reverse())?.shape).toBe('triangle');
    expect(recognizeShape(path([[0,50],[50,0],[100,50],[50,100],[0,50]]))?.shape).toBe('diamond');
    expect(recognizeShape(Array.from({length: 33}, (_,i) => ({
      x: 20 + 90 * Math.cos(i * Math.PI / 16), y: 45 + 50 * Math.sin(i * Math.PI / 16)
    })))?.shape).toBe('ellipse');
  });

  it('leaves small, open and ambiguous gestures as ink', () => {
    for (const line of [[], [[20,5]], [[3,2],[8,6]], [[0,0],[80,90],[140,0]], [[0,0],[80,80],[0,80],[80,0],[0,0]]]) {
      expect(recognizeShape(path(line))).toBeNull();
    }
  });

  it('groups multi-stroke symbols, independent of writing direction and order', () => {
    const strokes = [[[10,0],[10,70]], [[42,35],[100,35]], [[71,5],[71,65]], [[134,0],[134,70]]].map(path);
    expect(recognizeWriting(strokes.reverse().map(line => line.reverse()), true)).toBe('1+1');
    expect(recognizeWriting([[[2,20],[80,20]],[[2,55],[80,55]]].map(path), true)).toBe('=');
  });

  it('recognizes a printed note with line breaks and spaces', () => {
    const strokes = [[[0,0],[0,70]],[[45,0],[45,70]],[[0,35],[45,35]],[[60,0],[100,0]],[[80,0],[80,70]],[[60,70],[100,70]]].map(path);
    const nextLine = strokes.map(line => line.map(p => ({ x: p.x, y: p.y + 130 })));
    const word = strokes.map(line => line.map(p => ({ x: p.x + 165, y: p.y })));
    expect(recognizeWriting([...word, ...nextLine, ...strokes], false)).toBe('HI HI\nHI');
    expect(recognizeWriting([], false)).toBe('');
  });
});
