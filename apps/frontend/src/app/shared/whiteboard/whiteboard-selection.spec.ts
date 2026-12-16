import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Whiteboard, type WhiteboardCommand, type WhiteboardTextElement, type WhiteboardPage } from './whiteboard';

interface SelectionHarness {
  revealSelection(): void;
  zoom(): number;
  fitContent(): void;
  selectTool(tool: 'select'): void;
  setSelection(ids: string[]): void;
  editSelectedTextBlock(): void;
  undo(): void;
  redo(): void;
  toggleSelectionTextFormat(key: 'bold' | 'italic' | 'underline'): void;
  selectionSurfaceSize: { set(value: { width: number; height: number }): void };
  selectionToolbarPosition(): { left: number; top: number; width: number };
  createHybridPdfPages(pages: WhiteboardPage[], width: number, height: number): Array<{ jpegDataUrl: string; vectorContent?: string }>;
}

describe('Whiteboard contextual selection tools', () => {
  const fixtures: ComponentFixture<Whiteboard>[] = [];
  const initialText: WhiteboardTextElement = { id: 'text-1', type: 'text', text: 'Explain your thinking\nShow each step', position: { x: 140, y: 240 }, width: 320, fontSize: 28, color: '#071c41', align: 'left' };
  const harness = (fixture: ComponentFixture<Whiteboard>) => fixture.componentInstance as unknown as SelectionHarness;
  const text = (fixture: ComponentFixture<Whiteboard>, id = 'text-1') => fixture.componentInstance.exportBoardState().pages[0]!.elements.find(element => element['id'] === id) as unknown as WhiteboardTextElement;
  const button = (fixture: ComponentFixture<Whiteboard>, label: string) => fixture.nativeElement.querySelector(`.selection-toolbar button[aria-label="${label}"]`) as HTMLButtonElement;
  const control = (fixture: ComponentFixture<Whiteboard>, label: string) => fixture.nativeElement.querySelector(`.selection-toolbar [aria-label="${label}"]`) as HTMLInputElement | HTMLSelectElement;

  async function create(readOnly = false) {
    const fixture = TestBed.createComponent(Whiteboard);
    fixtures.push(fixture);
    fixture.componentRef.setInput('readOnly', readOnly);
    fixture.componentRef.setInput('initialState', { schemaVersion: 1, activePageId: 'p1', pages: [{ id: 'p1', title: 'Lesson', tags: [], order: 0, template: 'blank', view: { zoom: 1, panX: 0, panY: 0 }, elements: [structuredClone(initialText)] }] });
    fixture.nativeElement.style.cssText = 'width:800px;height:700px';
    fixture.detectChanges();
    await fixture.whenStable();
    if (!readOnly) harness(fixture).selectTool('select');
    harness(fixture).setSelection(['text-1']);
    fixture.detectChanges();
    return fixture;
  }
  function change(fixture: ComponentFixture<Whiteboard>, label: string, value: string) {
    const input = control(fixture, label);
    input.value = value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }
  beforeEach(async () => { await TestBed.configureTestingModule({ imports: [Whiteboard] }).compileComponents(); });
  afterEach(() => { fixtures.splice(0).forEach(fixture => fixture.destroy()); });

  it('keeps selection through unrelated strokes, including their removal, and clears deleted selections', async () => {
    const editor = await create();
    const instance = editor.componentInstance;
    const another = { ...initialText, id: 'peer', text: 'Student note' };
    instance.applyCommand({ type: 'upsert', pageId: 'p1', element: another });
    editor.detectChanges();
    expect(button(editor, 'Bold')).toBeTruthy();
    instance.applyCommand({ type: 'delete', pageId: 'p1', elementId: another.id });
    editor.detectChanges();
    expect(button(editor, 'Bold')).toBeTruthy();
    instance.applyCommand({ type: 'delete', pageId: 'p1', elementId: initialText.id });
    editor.detectChanges();
    expect(button(editor, 'Bold')).toBeNull();
  });

  it('keeps a local text draft through a peer edit and drops it if the original is removed', async () => {
    const editor = await create();
    harness(editor).editSelectedTextBlock();
    editor.detectChanges();
    const draft = editor.nativeElement.querySelector('textarea');
    draft.value = 'Work in progress';
    draft.dispatchEvent(new Event('input', { bubbles: true }));
    editor.componentInstance.applyCommand({ type: 'upsert', element: { ...initialText, id: 'peer' } });
    editor.detectChanges();
    expect(editor.nativeElement.querySelector('textarea').value).toBe('Work in progress');
    editor.componentInstance.applyCommand({ type: 'delete', elementId: 'text-1' });
    editor.detectChanges();
    expect(editor.nativeElement.querySelector('textarea')).toBeNull();
  });

  it('removes editing controls as soon as permission ends', async () => {
    const editor = await create();
    editor.componentRef.setInput('readOnly', true);
    editor.detectChanges();
    expect(editor.nativeElement.querySelector('.selection-toolbar')).toBeNull();
    editor.componentRef.setInput('readOnly', false);
    editor.detectChanges();
    harness(editor).selectTool('select');
    editor.detectChanges();
    expect(editor.nativeElement.querySelector('.selection-toolbar')).toBeNull();
  });

  it('fits lesson content into a viewer viewport without changing the drawing', async () => {
    const viewer = await create(true);
    const before = viewer.componentInstance.exportBoardState();
    harness(viewer).selectionSurfaceSize.set({width:390,height:500});
    harness(viewer).fitContent();
    const page = viewer.componentInstance.exportBoardState().pages[0]!;
    expect(page.elements).toEqual(before.pages[0]!.elements);
    const view = page.view as {zoom:number;panX:number;panY:number};
    expect(view.zoom).toBeGreaterThan(0);
    expect(initialText.position.x * view.zoom + view.panX).toBeGreaterThanOrEqual(31);
    expect((initialText.position.x + initialText.width!) * view.zoom + view.panX).toBeLessThanOrEqual(359);
  });

  it('exposes selection-specific controls and hides all edit tools for a viewer', async () => {
    const editor = await create();
    expect(control(editor, 'Text font')).toBeTruthy();
    const viewer = await create(true);
    expect(viewer.nativeElement.querySelector('.selection-toolbar')).toBeNull();
    harness(viewer).toggleSelectionTextFormat('bold');
    expect(text(viewer).format).toBeUndefined();
  });

  it('synchronizes formatting, undo and redo to another board and restores it after reload', async () => {
    const editor = await create();
    const viewer = await create(true);
    editor.componentInstance.commandCommitted.subscribe(command => viewer.componentInstance.applyCommand(command));
    button(editor, 'Bold').click();
    editor.detectChanges();
    expect(text(editor).format?.bold).toBeTrue();
    expect(text(viewer).format?.bold).toBeTrue();
    harness(editor).undo();
    editor.detectChanges();
    expect(button(editor, 'Bold')).not.toBeNull();
    expect(text(viewer).format).toBeUndefined();
    harness(editor).redo();
    const restored = await create();
    restored.componentInstance.importBoardState(editor.componentInstance.exportBoardState());
    expect(text(restored).format?.bold).toBeTrue();
  });

  it('applies typography and alignment to every selected text object', async () => {
    const editor = await create();
    editor.componentInstance.applyCommand({ type: 'upsert', pageId: 'p1', element: { ...initialText, id: 'text-2', position: { x: 490, y: 250 } } } as WhiteboardCommand);
    harness(editor).setSelection(['text-1', 'text-2']);
    editor.detectChanges();
    change(editor, 'Text font', 'serif');
    change(editor, 'Selected text size', '40');
    change(editor, 'Text alignment', 'center');
    change(editor, 'Line spacing', '1.5');
    button(editor, 'Italic').click();
    button(editor, 'Underline').click();
    for (const id of ['text-1', 'text-2']) {
      const result = text(editor, id);
      expect(result.fontSize).toBe(40);
      expect(result.align).toBe('center');
      expect(result.format).toEqual({ fontFamily: 'serif', lineHeight: 1.5, italic: true, underline: true });
    }
  });

  it('keeps a text draft open while using the toolbar and commits its style once', async () => {
    const editor = await create();
    harness(editor).editSelectedTextBlock();
    editor.detectChanges();
    const emitted: WhiteboardCommand[] = [];
    editor.componentInstance.commandCommitted.subscribe(command => emitted.push(command));
    change(editor, 'Text font', 'mono');
    change(editor, 'Selection color', '#b32658');
    control(editor, 'Text font').focus();
    const textarea = editor.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    textarea.dispatchEvent(new Event('blur'));
    await new Promise(resolve => setTimeout(resolve, 180));
    editor.detectChanges();
    expect(editor.nativeElement.querySelector('textarea')).not.toBeNull();
    expect(text(editor).format).toBeUndefined();
    expect(text(editor).color).toBe('#071c41');
    expect(emitted.length).toBe(0);
    button(editor, 'Finish text').click();
    expect(text(editor).format?.fontFamily).toBe('mono');
    expect(text(editor).color).toBe('#b32658');
    expect(emitted.filter(command => command.type === 'upsert').length).toBe(1);
  });

  it('preserves styled text during editing and cancel without adding history changes', async () => {
    const editor = await create();
    button(editor, 'Bold').click();
    harness(editor).editSelectedTextBlock();
    editor.detectChanges();
    button(editor, 'Italic').click();
    button(editor, 'Cancel text').click();
    expect(text(editor).format).toEqual({ bold: true });
    harness(editor).undo();
    expect(text(editor).format).toBeUndefined();
  });

  it('uses requested fonts for canvas painting and preserves appearance in PDF export', async () => {
    const editor = await create();
    const context = (editor.nativeElement.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!;
    const fonts: string[] = [];
    const paint = context.fillText.bind(context);
    spyOn(context, 'fillText').and.callFake((value, x, y, maxWidth) => {
      fonts.push(context.font);
      if (maxWidth === undefined) paint(value, x, y); else paint(value, x, y, maxWidth);
    });
    change(editor, 'Text font', 'serif');
    button(editor, 'Bold').click();
    button(editor, 'Italic').click();
    expect(fonts.some(font => font.includes('italic') && /bold|700/.test(font) && font.includes('Georgia'))).withContext(fonts.join('\n')).toBeTrue();
    const exported = editor.componentInstance.exportBoardState();
    const pdfPages = harness(editor).createHybridPdfPages(exported.pages as unknown as WhiteboardPage[], 800, 600);
    expect(pdfPages[0]!.jpegDataUrl).toMatch(/^data:image\/jpeg;base64,/);
    expect(pdfPages[0]!.vectorContent).toBeUndefined();
    expect(text(editor).format).toEqual({ fontFamily: 'serif', bold: true, italic: true });
  });

  it('clamps the contextual toolbar inside a narrow canvas and rejects invalid sizes', async () => {
    const editor = await create();
    harness(editor).selectionSurfaceSize.set({ width: 300, height: 600 });
    const position = harness(editor).selectionToolbarPosition();
    expect(position.left).toBeGreaterThanOrEqual(0);
    expect(position.left + position.width).toBeLessThanOrEqual(300);
    change(editor, 'Selected text size', '900');
    expect(text(editor).fontSize).toBe(28);
  });

  it('keeps a temporary adjustment for the toolbar out of saved views and undo history', async () => {
    const editor = await create();
    const instance = editor.componentInstance;
    const saved = instance.exportBoardState();
    const tools = harness(editor);
    tools.selectionSurfaceSize.set({ width: 280, height: 420 });
    tools.revealSelection();
    expect(tools.zoom()).toBeLessThan(1);
    expect(instance.exportBoardState()).toEqual(saved);
    tools.toggleSelectionTextFormat('bold');
    expect(text(editor).format?.bold).toBeTrue();
    tools.undo();
    expect(instance.exportBoardState()).toEqual(saved);
  });

  it('keeps neutral text readable on dark paper without changing the saved color', async () => {
    const editor = await create();
    editor.nativeElement.style.setProperty('--canvas-bg', '#081b32');
    const context = (editor.nativeElement.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!;
    const colors: Array<string | CanvasGradient | CanvasPattern> = [];
    const paint = context.fillText.bind(context);
    spyOn(context, 'fillText').and.callFake((value, x, y) => { colors.push(context.fillStyle); paint(value, x, y); });
    button(editor, 'Bold').click();
    expect(colors).toContain('#f1f5f9');
    expect(text(editor).color).toBe('#071c41');
    colors.length = 0;
    change(editor, 'Selection fill color', '#ffd150');
    expect(colors).toContain('#071c41');
    expect(text(editor).color).toBe('#071c41');
  });

  it('restores the selected text toolbar after temporarily panning with Space', async () => {
    const editor = await create();
    const canvas = editor.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    spyOn(canvas, 'setPointerCapture');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    for (const [type, clientX, clientY] of [['pointerdown', 120, 160], ['pointermove', 80, 120], ['pointerup', 80, 120]] as const) {
      canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX, clientY, bubbles: true }));
    }
    canvas.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
    editor.detectChanges();
    expect(button(editor, 'Bold')).not.toBeNull();
    expect(editor.componentInstance.exportBoardState().pages[0]!.view?.panX).toBe(-40);
    expect(text(editor).position).toEqual(initialText.position);
  });
});
