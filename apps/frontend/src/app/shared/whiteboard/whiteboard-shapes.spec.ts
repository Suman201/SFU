import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Whiteboard, type WhiteboardCommand, type WhiteboardElement, type WhiteboardShapeElement } from './whiteboard';
import { SHAPE_LIBRARY, shapeIcon, shapePath, shapePdfPath } from './shape-library';

describe('Whiteboard shape library and attached connectors', () => {
  const fixtures: ComponentFixture<Whiteboard>[] = [];
  beforeEach(async () => { await TestBed.configureTestingModule({ imports:[Whiteboard] }).compileComponents(); });
  afterEach(() => fixtures.splice(0).forEach(fixture => fixture.destroy()));
  function create() {
    const fixture = TestBed.createComponent(Whiteboard); fixtures.push(fixture);
    fixture.componentRef.setInput('initialState',{schemaVersion:1,activePageId:'lesson',pages:[{id:'lesson',title:'Lesson',tags:[],order:0,template:'blank',view:{zoom:1,panX:0,panY:0},elements:[]}]});
    fixture.nativeElement.style.width='1000px'; fixture.nativeElement.style.height='700px'; fixture.detectChanges();
    const model = fixture.componentInstance as any;
    return {fixture,model,board:fixture.componentInstance, elements:() => fixture.componentInstance.exportBoardState().pages[0]!.elements as unknown as WhiteboardShapeElement[]};
  }
  const box = (id:string,x=100): WhiteboardShapeElement => ({id,type:'shape',shape:'rectangle',from:{x,y:100},to:{x:x+160,y:210},strokeColor:'#071c41',fillColor:null,width:2});
  function seed(model:any) {
    model.pushHistory(); model.addElement(box('a')); model.pushHistory(); model.addElement({...box('b',450),shape:'speech-bubble'});
    model.pushHistory(); model.addElement({id:'link',type:'shape',shape:'elbow-connector',strokeColor:'#071c41',fillColor:null,width:2,from:{x:260,y:155},to:{x:450,y:155},fromBinding:{elementId:'a',side:'right'},toBinding:{elementId:'b',side:'left'}});
  }
  it('provides at least fifty distinct, drawable and exportable vector shapes', () => {
    expect(SHAPE_LIBRARY.length).toBeGreaterThanOrEqual(50);
    expect(new Set(SHAPE_LIBRARY.map(shape => shape.id)).size).toBe(SHAPE_LIBRARY.length);
    for (const shape of SHAPE_LIBRARY) {
      const commands=shapePath(shape.id,{x:120,y:240},{x:10,y:25});
      expect(commands.length).withContext(shape.id).toBeGreaterThan(0);
      expect(commands.every(command => command.values.every(Number.isFinite))).withContext(shape.id).toBeTrue();
      expect(() => new Path2D(shapeIcon(shape.id))).withContext(shape.id).not.toThrow();
      expect(shapePdfPath(commands,800)).withContext(shape.id).toContain(' m');
    }
  });
  it('moves attached endpoints on both peers, and restores them through undo and redo', () => {
    const teacher=create(), student=create();
    teacher.board.commandCommitted.subscribe(command => student.board.applyCommand(command));
    seed(teacher.model);
    teacher.model.selectedElementIds.set(['a']); teacher.model.pushHistory(); teacher.model.moveSelected(60,40); teacher.model.emitSelectionUpserts();
    const link=teacher.elements().find(shape => shape.id==='link')!;
    expect(link.from).toEqual({x:320,y:195}); expect(link.to).toEqual({x:450,y:155});
    expect(student.elements()).toEqual(teacher.elements());
    teacher.model.undo(); expect(teacher.elements().find(shape => shape.id==='link')!.from).toEqual({x:260,y:155}); expect(student.elements()).toEqual(teacher.elements());
    teacher.model.redo(); expect(student.elements().find(shape => shape.id==='link')!.from).toEqual({x:320,y:195});
  });
  it('keeps the last endpoint when a target is removed and reattaches it when deletion is undone', () => {
    const {model,elements}=create(); seed(model);
    model.selectedElementIds.set(['a']); model.pushHistory(); model.moveSelected(40,20); model.emitSelectionUpserts();
    model.deleteSelected(); expect(elements().find(shape => shape.id==='link')!.from).toEqual({x:300,y:175});
    model.undo(); expect(elements().find(shape => shape.id==='a')).toBeTruthy(); expect(elements().find(shape => shape.id==='link')!.from).toEqual({x:300,y:175});
  });
  it('remaps copied connector references and detaches copies made without their target shapes', () => {
    const {model,elements}=create(); seed(model);
    const pasted=model.cloneElementsForPaste(elements(),24) as WhiteboardShapeElement[];
    const connector=pasted.find(shape => shape.shape==='elbow-connector')!;
    expect(connector.fromBinding!.elementId).toBe(pasted[0]!.id); expect(connector.toBinding!.elementId).toBe(pasted[1]!.id);
    expect(connector.fromBinding!.elementId).not.toBe('a');
    const detached=model.cloneElementsForPaste([elements().find(shape => shape.id==='link')!],24)[0];
    expect(detached.fromBinding).toBeUndefined(); expect(detached.toBinding).toBeUndefined();
    model.selectedElementIds.set(['a','b','link']); model.duplicateSelected();
    const duplicate=elements().filter(shape => shape.id!=='a' && shape.id!=='b' && shape.id!=='link');
    expect(duplicate.find(shape => shape.shape==='elbow-connector')!.fromBinding!.elementId).toBe(duplicate[0]!.id);
  });
  it('synchronizes styling and shape replacement while keeping identity, text and size', () => {
    const teacher=create(), student=create(); teacher.board.commandCommitted.subscribe(command => student.board.applyCommand(command));
    teacher.model.pushHistory(); teacher.model.addElement({...box('labelled'),text:'An idea'}); teacher.model.selectedElementIds.set(['labelled']);
    teacher.model.styleSelectedShapes('borderStyle',{target:{value:'dashed'}}); teacher.model.styleSelectedShapes('opacity',{target:{value:'60'}});
    teacher.model.shapeReplaceMode.set(true); teacher.model.selectShapeTool('cloud');
    const shape=teacher.elements()[0]!;
    expect(shape.id).toBe('labelled'); expect(shape.text).toBe('An idea'); expect(shape.from).toEqual({x:100,y:100}); expect(shape.shape).toBe('cloud');
    expect(shape.borderStyle).toBe('dashed'); expect(shape.opacity).toBe(.6); expect(student.elements()).toEqual(teacher.elements());
    teacher.model.undo(); expect(teacher.elements()[0]!.shape).toBe('rectangle');
  });
  it('does not edit a read-only board through library, style or drop handlers', () => {
    const {fixture,model,board,elements}=create(); seed(model); const before=structuredClone(elements());
    const commands:WhiteboardCommand[]=[]; board.commandCommitted.subscribe(command => commands.push(command));
    fixture.componentRef.setInput('readOnly',true); fixture.detectChanges(); model.selectedElementIds.set(['a']);
    model.insertLibraryShape('cloud',{x:10,y:10}); model.styleSelectedShapes('width',{target:{value:'8'}}); model.shapeReplaceMode.set(true); model.selectShapeTool('heart');
    expect(elements()).toEqual(before); expect(commands).toEqual([]);
  });
  it('keeps asymmetric arrow geometry correct after quarter-turn rotation and flipping', () => {
    const {model}=create();
    const arrow={...box('arrow'),shape:'arrow-right'};
    const rotated=model.rotateElement(arrow,{x:100,y:100,width:160,height:110},'right') as WhiteboardShapeElement;
    const points=shapePath(rotated.shape,rotated.from,rotated.to,rotated.cornerRadius,rotated.orientation).flatMap(command => command.values);
    expect(rotated.orientation).toEqual([-0,1,-1,0]);
    let tip=false; for(let i=0;i<points.length;i+=2) if(points[i]===180 && points[i+1]===235) tip=true;
    expect(tip).toBeTrue();
  });
  it('publishes inline shape text after updating local state so the other participant receives it', () => {
    const teacher=create(),student=create(); teacher.board.commandCommitted.subscribe(command => student.board.applyCommand(command));
    teacher.model.pushHistory(); teacher.model.addElement(box('label'));
    teacher.model.textDraft.set({x:100,y:100,value:'Shared label',mode:'shape-text',elementId:'label'});
    teacher.model.commitTextDraft();
    expect(student.elements()[0]!.text).toBe('Shared label'); expect(student.elements()).toEqual(teacher.elements());
  });
  it('keeps shape replacement accessible when the Shapes toolbar item was hidden', () => {
    const {model,fixture}=create(); model.addElement(box('shape')); model.selectedElementIds.set(['shape']);
    model.setToolPlacement('shapes','hidden'); model.openShapeReplacement(new MouseEvent('click')); fixture.detectChanges();
    try { expect(fixture.nativeElement.querySelector('[aria-labelledby="shape-library-title"]')).toBeTruthy(); } finally { model.resetToolbarPlacements(); }
  });
  it('adapts neutral ink to dark paper without changing saved or other colored elements', () => {
    const {model,elements}=create(); model.addElement(box('ink'));
    spyOn(model,'cssVariable').and.returnValue('#0a1930'); model.render();
    expect(model.boardInkColor('#071c41')).toBe('#f1f5f9');
    expect(model.boardInkColor('#071c41','#FFD150')).toBe('#071c41');
    expect(model.boardInkColor('#F26076')).toBe('#F26076');
    expect(elements()[0]!.strokeColor).toBe('#071c41');
  });
  it('detaches connector endpoints without moving the line and allows undo', () => {
    const {model,elements}=create(); seed(model); model.selectedElementIds.set(['link']);
    const from=elements().find(shape => shape.id==='link')!.from;
    model.detachSelectedConnectors(); const detached=elements().find(shape => shape.id==='link')!;
    expect(detached.from).toEqual(from); expect(detached.fromBinding).toBeUndefined();
    model.undo(); expect(elements().find(shape => shape.id==='link')!.fromBinding!.elementId).toBe('a');
  });
  it('fits long shape labels without changing the stored text', () => {
    const {model}=create(); const text='Supercalifragilisticexpialidocious is a very long label for this diagram';
    const shape={...box('long'),shape:'triangle',text,fontSize:32};
    const layout=model.shapeLabelLayout(shape);
    expect(layout.lines.every((line:string) => model.pdfMeasureText(line,layout.fontSize)<=layout.width+1)).toBeTrue();
    expect(layout.lines.length*layout.lineHeight).toBeLessThanOrEqual(110*.42);
    expect(shape.text).toBe(text);
  });
  it('exports rounded, triangular and labelled shapes using their actual outline and text', () => {
    const {model}=create();
    const triangle=model.pdfShapeElement({...box('triangle'),shape:'triangle',text:'Connect ideas'},800) as string;
    expect(triangle).toContain('(Connect)'); expect(triangle).toContain('(ideas)'); expect(triangle).toContain('180 700 m'); expect(triangle).not.toContain(' c');
    const rounded=model.pdfShapeElement({...box('rounded'),shape:'rounded-rect'},800) as string;
    expect(rounded).toContain(' c');
  });
});
