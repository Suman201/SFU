import type { WhiteboardCommand, WhiteboardElement, WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import { applyWhiteboardMemoryCommand } from './whiteboard-memory-reducer';

export function blankBoard(): WhiteboardMemorySnapshot {
  return { schemaVersion: 1, pages: [{ id: 'page-1', title: 'Worksheet', order: 0, elements: [], tags: [] }] };
}

// Students replay the content already visible to them. Never send deleted work to a learner.
export function visibleEdits(snapshot: WhiteboardMemorySnapshot) {
  const commands: WhiteboardCommand[] = [];
  const initial: WhiteboardMemorySnapshot = {
    schemaVersion: 1, activePageId: snapshot.pages[0]?.id,
    pages: snapshot.pages.map((page, i) => {
      if (i) commands.push({ type: 'page-select', pageId: page.id });
      for (const item of page.elements) {
        commands.push({ type: 'upsert', pageId: page.id, element: item as unknown as WhiteboardElement });
      }
      return { ...page, elements: [] };
    })
  };
  // A scrub across a large deck only needs slices of the visible element arrays.
  // Avoid cloning every intervening state when seeking to a distant position.
  const at = (step: number): WhiteboardMemorySnapshot => {
    let remaining = step;
    let activePageId = initial.activePageId;
    const pages = snapshot.pages.map((page, index) => {
      if (index) remaining--;
      if (remaining >= 0) activePageId = page.id;
      const elements = page.elements.slice(0, Math.max(0, remaining));
      remaining -= page.elements.length;
      return { ...page, elements };
    });
    return { schemaVersion: 1, activePageId, pages };
  };
  return { initial, commands, at };
}

// Keep one cursor and one baseline instead of a full copy of the deck for every edit.
export class ReplayCursor {
  private position = 0;
  private snapshot: WhiteboardMemorySnapshot;
  constructor(private readonly initial: WhiteboardMemorySnapshot, readonly commands: WhiteboardCommand[]) {
    this.snapshot = initial;
  }

  at(position: number): WhiteboardMemorySnapshot {
    if (position < this.position) {
      this.position = 0;
      this.snapshot = this.initial;
    }
    while (this.position < Math.min(position, this.commands.length)) {
      const command = this.commands[this.position++]!;
      const state = applyWhiteboardMemoryCommand(this.snapshot, command);
      if (command.type === 'page-upsert') state.activePageId = command.page.id;
      else if (command.type !== 'page-delete' && command.pageId) state.activePageId = command.pageId;
      this.snapshot = state;
    }
    return this.snapshot;
  }
}
