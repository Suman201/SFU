import type { WhiteboardCommand, WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import { blankBoard, ReplayCursor, visibleEdits } from './board-replay';

describe('Lesson replay', () => {
  const item = { type: 'text', id: 'first', text: 'answer' };
  const other = { type: 'shape', id: 'second', shape: 'rectangle' };
  const page = { id: 'next', title: 'Next page', tags: [], order: 1 };
  const initial: WhiteboardMemorySnapshot = { ...blankBoard(), activePageId: 'page-1' };

  it('replays actual changes in order and leaves the original snapshot unchanged when seeking', () => {
    const commands: WhiteboardCommand[] = [
      { type: 'upsert', element: item }, { type: 'page-upsert', page },
      { type: 'upsert', element: other, pageId: 'next' },
      { type: 'delete', pageId: 'page-1', elementId: 'first' }, { type: 'page-delete', pageId: 'next' }
    ];
    const cursor = new ReplayCursor(initial, commands);
    expect(cursor.at(3).activePageId).toBe('next');
    expect(cursor.at(3).pages[1]!.elements).toEqual([other]);
    expect(cursor.at(4).pages[0]!.elements).toEqual([]);
    expect(cursor.at(5).pages.length).toBe(1);
    expect(cursor.at(1).pages[0]!.elements).toEqual([item]);
    expect(cursor.at(0)).toEqual(initial);
    expect(initial.pages[0]!.elements.length).toBe(0);
  });

  it('scrubs student-visible content without exposing hidden edits or losing backgrounds', () => {
    const live = blankBoard();
    live.pages[0]!.elements.push(item);
    live.pages.push({ ...page, elements: [other], background: { name: 'lesson' } });
    const cursor = visibleEdits(live);
    expect(cursor.commands.length).toBe(3);
    expect(cursor.at(0).pages[0]!.elements).toEqual([]);
    expect(cursor.at(3).pages[1]!.elements).toEqual([other]);
    expect(cursor.at(2).activePageId).toBe('next');
    expect(cursor.at(2).pages[1]!.background).toEqual({ name: 'lesson' });
    expect(cursor.at(1).activePageId).toBe('page-1');
    expect(cursor.at(1).pages[1]!.elements).toEqual([]);
    expect(live.pages[1]!.elements).toEqual([other]);
  });
});
