import { containsBox, fitBoard, placeToolbar, resizeView, screenRect } from './whiteboard-viewport';

describe('Whiteboard viewport geometry', () => {
  it('preserves the board point at the centre of a manually zoomed view through rotation', () => {
    const view = { zoom: 1.6, panX: -432, panY: -230 };
    const portrait = { width: 388, height: 631 };
    const landscape = { width: 842, height: 182 };
    const next = resizeView(view, portrait, landscape);
    expect(next.zoom).toBe(view.zoom);
    expect(next.panX).toBe(-205);
    expect(next.panY).toBe(-454.5);
    expect(resizeView(next, landscape, portrait)).toEqual(view);
  });

  it('fits tall content in a short viewport without losing the top or bottom', () => {
    const lesson = { x: -250, y: 130, width: 681, height: 850 };
    const view = fitBoard(lesson, { x: 16, y: 16, width: 810, height: 104 });
    expect(containsBox({ x: 15, y: 15, width: 812, height: 106 }, screenRect(lesson, view))).toBeTrue();
  });

  it('places tools on the free side of a selection and clears zoom controls', () => {
    const surface = { width: 1364, height: 618 };
    const tools = { width: 424, height: 54 };
    const position = (y: number, height: number) => placeToolbar({ x: 30, y, width: 200, height }, surface, tools);
    expect(position(10, 60).top).toBeGreaterThan(70);
    expect(position(515, 70).top + 54).toBeLessThan(515);
    expect(position(10, 570).left).toBeGreaterThan(230);
    expect(position(10, 570).top + 54).toBeLessThanOrEqual(surface.height - 72);
  });
});
