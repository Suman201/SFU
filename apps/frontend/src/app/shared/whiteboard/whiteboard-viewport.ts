export interface BoardSize { width: number; height: number }
export interface BoardRect extends BoardSize { x: number; y: number }
export interface BoardView { zoom: number; panX: number; panY: number }

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

export function screenRect(box: BoardRect, view: BoardView): BoardRect {
  return { x: box.x * view.zoom + view.panX, y: box.y * view.zoom + view.panY,
    width: box.width * view.zoom, height: box.height * view.zoom };
}

export function centreOn(box: BoardRect, area: BoardRect, zoom: number): BoardView {
  return {
    zoom,
    panX: Math.round(area.x + area.width / 2 - (box.x + box.width / 2) * zoom),
    panY: Math.round(area.y + area.height / 2 - (box.y + box.height / 2) * zoom)
  };
}

export function fitBoard(box: BoardRect, area: BoardRect, maxZoom = 2.5): BoardView {
  return centreOn(box, area, Math.min(maxZoom, area.width / Math.max(1, box.width), area.height / Math.max(1, box.height)));
}

export function resizeView(view: BoardView, before: BoardSize, after: BoardSize): BoardView {
  return { ...view, panX: view.panX + (after.width - before.width) / 2, panY: view.panY + (after.height - before.height) / 2 };
}

export function containsBox(area: BoardRect, box: BoardRect): boolean {
  return box.x >= area.x && box.y >= area.y && box.x + box.width <= area.x + area.width && box.y + box.height <= area.y + area.height;
}

// The tool strip is in CSS pixels. Try both axes before docking at the least obstructive edge.
export function placeToolbar(object: BoardRect, surface: BoardSize, tools: BoardSize) {
  const gap = 12;
  const { width, height } = tools;
  const right = surface.width - gap - width;
  const bottom = surface.height - height - 72;
  const x = clamp(object.x + (object.width - width) / 2, gap, right);
  const y = clamp(object.y + (object.height - height) / 2, gap, bottom);
  const above = object.y - height - gap;
  const below = object.y + object.height + gap;
  if (above >= gap) return { left: x, top: clamp(above, gap, bottom), width };
  if (below <= bottom) return { left: x, top: Math.max(gap, below), width };
  if (object.x + object.width + gap <= right) return { left: object.x + object.width + gap, top: y, width };
  if (object.x >= width + 2 * gap) return { left: object.x - width - gap, top: y, width };
  return { left: x, top: above > bottom - below + gap ? gap : Math.max(gap, bottom), width };
}
