import { draftStudyNotes, findSlides, renderStudyPages, topicTags } from './board-study';
import type { WhiteboardElement, WhiteboardPage } from './whiteboard';
import { normalizeWhiteboardSearch, matchingWhiteboardLine } from '@native-sfu/contracts';

describe('Whiteboard search and study notes', () => {
  function page(...elements: Partial<WhiteboardElement>[]): WhiteboardPage {
    return { id: 'one', title: 'Board 1', tags: [], template: 'grid', view: { zoom: 1, panX: 0, panY: 0 },
      elements: elements as WhiteboardElement[] };
  }
  const example = page(
    { type: 'text', text: 'Example 1: inverse operations' },
    { type: 'text', text: 'Subtract the same number from both sides of the equation.' },
    { type: 'equation', raw: '2x + 6 = 18' }, { type: 'text', text: 'Solution: x = 6' }
  );

  it('matches equations, labels, tables, diagrams and filenames without indexing asset data', () => {
    const mixed = page({ type: 'matrix', cells: [['Speed', 'Velocity']] }, { type: 'shape', text: 'Observation' },
      { type: 'diagram', labels: ['Input', 'Output'] }, { type: 'geometry', label: 'Midpoint' },
      { type: 'graph', title: 'Wave', functions: [{id:'a',color:'#123456',width:3,expression:'sin(x)'}] },
      { type: 'file', fileName: 'poem.pdf', dataUrl: 'binary-hidden' });
    for (const query of ['velocity', 'observation', 'input', 'midpoint', 'SIN(x)', 'poem.pdf']) {
      expect(findSlides([mixed], query).has('one')).withContext(query).toBeTrue();
    }
    expect(findSlides([mixed], 'binary-hidden').size).toBe(0);
    expect(findSlides([example], '2x+6=18').get('one')).toBe('2x + 6 = 18');
    expect(normalizeWhiteboardSearch('X − 3')).toBe('x-3');
    expect(matchingWhiteboardLine({ title: '', elements: [null, { type: 'text', text: 1 }] }, 'secret')).toBeUndefined();
  });

  it('extracts formulas once with source slide numbers and generates a distinct practice problem', () => {
    const before = JSON.stringify(example);
    const draft = draftStudyNotes([page(), example, example]);
    expect(draft.formulas.split('\n')).toEqual(['Slide 2 — 2x + 6 = 18', 'Slide 2 — x = 6']);
    expect(draft.summary).toContain('Subtract the same number');
    expect(draft.examples).toContain('Slide 2 — Example 1');
    expect(draft.homework).toContain('Solve 2x + 6 = 20');
    expect(JSON.stringify(example)).toBe(before);
  });

  it('does not present handwriting or template instructions as a solved example', () => {
    const blank = page({ type: 'stroke', points: [{ x: 9, y: 10 }] }, { type: 'text', text: 'Describe your method.' });
    const draft = draftStudyNotes([blank], new Set(['Describe your method.']));
    expect(draft.summary).toBe('');
    expect(draft.homework).toBe('');
    expect(draft.examples).toBe('');
    expect(renderStudyPages(draft)).toEqual([]);
  });

  it('suggests topic tags without overwriting existing tags', () => {
    expect(topicTags(example)[0]).toBe('inverse operations');
    const tagged = { ...example, tags: ['Inverse'] };
    const next = topicTags(tagged);
    expect(next).not.toContain('inverse');
    expect(next).toContain('operations');
    expect(tagged.tags).toEqual(['Inverse']);
  });

  it('paginates long and multilingual study text', () => {
    const draft = draftStudyNotes([example]);
    const pages = renderStudyPages({ ...draft, summary: 'Δx = 3, 三角形\n'.repeat(50) });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.every(p => p.jpegDataUrl.startsWith('data:image/jpeg;base64,'))).toBeTrue();
  });
});
