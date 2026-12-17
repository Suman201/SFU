import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Whiteboard, type WhiteboardTool } from './whiteboard';

describe('Whiteboard turn controls', () => {
  let fixture: ComponentFixture<Whiteboard>;
  const button = (name: string) => fixture.nativeElement.querySelector('button[aria-label="' + name + '"]') as HTMLButtonElement | null;
  const grant = (tools: WhiteboardTool[]) => {
    fixture.componentRef.setInput('allowedTools', tools);
    fixture.componentRef.setInput('readOnly', false);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Whiteboard] }).compileComponents();
    fixture = TestBed.createComponent(Whiteboard);
    fixture.nativeElement.style.cssText = 'width:1100px;height:720px;';
    fixture.componentRef.setInput('studentView', true);
    fixture.componentRef.setInput('allowClear', false);
    fixture.componentRef.setInput('allowExport', false);
    fixture.componentRef.setInput('allowAssetImport', false);
    fixture.componentRef.setInput('allowPageManagement', false);
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('opens directly in pen mode and respects subsequent navigation choices', () => {
    expect(button('Writing Pen')).toBeNull();
    grant(['pen', 'pan', 'laser']);
    expect(button('Writing Pen')?.getAttribute('aria-pressed')).toBe('true');
    expect(button('Select and move')).toBeNull();
    expect(button('Eraser')).toBeNull();
    expect(button('Text')).toBeNull();
    expect(button('Shape options')).toBeNull();
    expect(button('Customize toolbar')).toBeNull();
    button('Pan')!.click();
    fixture.detectChanges();
    expect(button('Pan')?.getAttribute('aria-pressed')).toBe('true');
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    expect(button('Writing Pen')).toBeNull();
    expect(button('Follow teacher')).toBeTruthy();
  });

  it('keeps the full worksheet framed when the last labels arrive in separate batches', () => {
    const board = fixture.componentInstance;
    const surface = fixture.nativeElement.querySelector('.whiteboard-surface') as HTMLElement;
    surface.style.cssText = 'flex: none; width: 388px; height: 634px;';
    const view = board as unknown as {
      resizeWhiteboard(): void;
      latestWork?: { x: number; y: number; width: number; height: number };
      followLesson(force?: boolean): void;
      currentView(): { zoom: number; panX: number; panY: number };
    };
    view.resizeWhiteboard();
    board.applyCommand({ type: 'upsert', element: {
      id: 'worksheet', type: 'shape', shape: 'rectangle', strokeColor: '#e94150', fillColor: '#ffffff',
      width: 2, from: { x: 60, y: 36 }, to: { x: 740, y: 630 }
    } });
    view.followLesson(true);
    const before = view.currentView();
    expect(before.panY + 36 * before.zoom).toBeGreaterThanOrEqual(0);
    for (const y of [538, 578]) {
      view.latestWork = { x: 74, y, width: 652, height: 32 };
      view.followLesson();
      expect(view.currentView()).toEqual(before);
    }
    view.latestWork = { x: 80, y: 110, width: 80, height: 30 };
    view.followLesson();
    expect(view.currentView().zoom).toBeGreaterThan(before.zoom);
  });

  it('keeps the teacher’s framing through a same-slide grant and a toolbar height change', () => {
    const board = fixture.componentInstance;
    const surface = fixture.nativeElement.querySelector('.whiteboard-surface') as HTMLElement;
    const view = board as unknown as {
      resizeWhiteboard(): void;
      currentView(): { zoom: number; panX: number; panY: number };
    };
    surface.style.cssText = 'flex: none; width: 388px; height: 634px;';
    view.resizeWhiteboard();
    board.applyCommand({ type: 'upsert', element: {
      id: 'worksheet', type: 'shape', shape: 'rectangle', strokeColor: '#e94150', fillColor: '#ffffff',
      width: 2, from: { x: 60, y: 36 }, to: { x: 740, y: 630 }
    } });
    board.receiveTeacherView({ pageId: board.currentPageId(), x: 400, y: 333, zoom: 0.56 });
    const before = view.currentView();
    expect(before.zoom).toBe(0.56);
    const snapshot = board.exportBoardState();
    board.importBoardState(snapshot, { preserveView: true });
    expect(view.currentView()).toEqual(before);
    grant(['pen', 'pan']);
    surface.style.height = '590px';
    view.resizeWhiteboard();
    expect(view.currentView()).toEqual(before);
    // A different slide must still restore its own saved view.
    const next = { ...snapshot.pages[0]!, id: 'next', view: { zoom: 0.75, panX: 12, panY: 24 } };
    board.importBoardState({ ...snapshot, activePageId: next.id, pages: [next] }, { preserveView: true });
    expect(view.currentView()).toEqual(next.view);
  });

  it('filters individual shapes and closes editing tools immediately on a downgrade', () => {
    grant(['pan', 'pen', 'select', 'eraser', 'rectangle', 'text']);
    expect(button('Select and move')).toBeTruthy();
    button('Shape options')!.click();
    fixture.detectChanges();
    const shapes = fixture.nativeElement.querySelectorAll('.shape-tile-btn');
    expect(shapes.length).toBe(1);
    expect(shapes[0].getAttribute('aria-label')).toBe('Rectangle');
    grant(['pan', 'pen']);
    expect(fixture.nativeElement.querySelector('.shape-library-panel')).toBeNull();
    expect(button('Select and move')).toBeNull();
    expect(button('Writing Pen')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the same student stroke visible on a white worksheet and the dark paper around it', () => {
    fixture.nativeElement.style.setProperty('--canvas-bg', '#122729');
    const board = fixture.componentInstance;
    board.applyCommand({ type: 'upsert', element: {
      id: 'worksheet', type: 'shape', shape: 'rectangle', strokeColor: '#e94150', fillColor: '#ffffff',
      width: 2, from: { x: 100, y: 60 }, to: { x: 250, y: 180 }
    } });
    board.applyCommand({ type: 'upsert', element: {
      id: 'attempt', type: 'stroke', color: '#071c41', width: 6, points: [{ x: 30, y: 120 }, { x: 200, y: 120 }]
    } });
    const canvas = fixture.nativeElement.querySelector('canvas.whiteboard-canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const pixel = (x: number) => Array.from(ctx.getImageData(x * devicePixelRatio, 120 * devicePixelRatio, 1, 1).data);
    expect(pixel(65)).toEqual([241, 245, 249, 255]);
    expect(pixel(175)).toEqual([7, 28, 65, 255]);
    expect(board.exportBoardState().pages[0]!.elements[1]?.['color']).toBe('#071c41');
  });

  it('keeps the remote cursor label distinct from its background', () => {
    fixture.componentRef.setInput('cursors', [{
      participantId: 'student', displayName: 'Student', color: '#071c41', position: { x: 90, y: 70 }
    }]);
    fixture.detectChanges();
    const label = fixture.nativeElement.querySelector('.cursor-label') as HTMLElement;
    expect(label.textContent).toContain('Student');
    const style = getComputedStyle(label);
    expect(style.color).not.toBe(style.backgroundColor);
  });

  it('rejects shortcuts for tools outside the grant', () => {
    grant(['pan', 'pen']);
    const board = fixture.componentInstance;
    const before = board.exportBoardState();
    for (const key of ['n', 'e', 'r', 't', 'l', 'v']) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key }));
    }
    fixture.detectChanges();
    expect(board.exportBoardState()).toEqual(before);
    expect(button('Writing Pen')?.getAttribute('aria-pressed')).toBe('true');
    expect(fixture.nativeElement.querySelector('textarea')).toBeNull();
  });
});
