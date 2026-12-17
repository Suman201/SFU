import { mergeGroupSheet } from './breakout-editor';
import { construction, measurements, moveVertex, validConstruction } from './linked-geometry';
import { blankBoard } from './board-replay';

describe('Linked geometry', () => {
  it('recalculates sides, perimeter, area and angles after dragging a point', () => {
    const triangle = construction('triangle');
    const next = moveVertex(triangle,2,{x:100,y:50});
    expect(measurements(triangle)).toContain('Area 30 u²');
    expect(measurements(next)).toContain('A 90°');
    expect(measurements(next)).toContain('CA 6');
    expect(measurements(moveVertex(next,2,{x:300,y:130}))).toContain('Area 20 u²');
    expect(measurements(moveVertex(next,2,{x:300,y:290}))).toContain('Collinear points');
    expect(moveVertex(next,2,{x:100,y:290})).toBe(next);
    expect(validConstruction({kind:'triangle',points:[]})).toBeFalse();
  });
  it('preserves radius when moving the centre and updates dependent measurements when moving the rim', () => {
    const circle = construction('circle');
    const moved = moveVertex(circle,0,{x:190,y:180});
    expect(measurements(moved)).toEqual(measurements(circle));
    expect(measurements(moveVertex(circle,1,{x:380,y:170}))).toEqual(['Radius 2','Diameter 4','Circumference 12.57','Area 12.57 u²']);
  });
});

describe('Shared group reconciliation', () => {
  function sheet(...values:string[]) {
    const data = blankBoard();
    data.pages[0]!.elements = values.map(v => ({id:v[0],text:v}));
    return data;
  }
  it('keeps independent additions when both writers submit at the same revision', () => {
    expect(mergeGroupSheet(sheet('a'),sheet('a','b'),sheet('a','c'))).toEqual(sheet('a','c','b'));
    expect(mergeGroupSheet(sheet('a'),sheet(),sheet('a','c'))).toEqual(sheet('c'));
    expect(mergeGroupSheet(sheet('a'),sheet('a','b'),sheet('a','b'))).toEqual(sheet('a','b'));
  });
  it('asks before overwriting changes to the same object or undoing another writer’s deletion', () => {
    const before = sheet('a'), mine = sheet('a1','b'), theirs = sheet('a2','c');
    expect(mergeGroupSheet(before,mine,theirs)).toBeNull();
    expect(mergeGroupSheet(before,mine,sheet())).toBeNull();
    expect(mergeGroupSheet(before,mine,theirs,'local')).toEqual(sheet('a1','c','b'));
    expect(mergeGroupSheet(before,mine,theirs,'remote')).toEqual(sheet('a2','c','b'));
    expect(before).toEqual(sheet('a'));
  });
});
