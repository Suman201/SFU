import type { WhiteboardPage } from './whiteboard';

import { matchingWhiteboardLine, normalizeWhiteboardSearch as searchable, whiteboardTextLines as linesOf } from '@native-sfu/contracts';

export interface StudyDraft {
  summary: string;
  topics: string;
  formulas: string;
  examples: string;
  homework: string;
}

const clean = (value: string) => value.replace(/\s+/gu, ' ').trim();

export function findSlides(pages: WhiteboardPage[], query: string) {
  const term = searchable(query);
  const matches = new Map<string, string>();
  for (const page of pages) {
    if (!term) { matches.set(page.id, ''); continue; }
    const match = matchingWhiteboardLine(page, term);
    if (match) {
      const index = searchable(match).indexOf(term);
      const start = Math.max(0, index - 25);
      const text = clean(match);
      matches.set(page.id, (start ? '…' : '') + text.slice(start, start + 105) + (start + 105 < text.length ? '…' : ''));
    }
  }
  return matches;
}

const stop = new Set('and are both sides same solving can from for that the this with into then their each your how what where when which there have has use example answer solution board page step steps find given show explain write'.split(' '));
function tokens(text: string) {
  return new Set((text.toLowerCase().match(/\p{L}[\p{L}\p{N}]{2,}/gu) ?? []).filter(word => !stop.has(word)));
}

export function topicTags(page: WhiteboardPage): string[] {
  const scores = new Map<string, number>();
  const add = (text: string, score: number) => {
    for (const word of tokens(text)) scores.set(word, (scores.get(word) ?? 0) + score);
  };
  add(page.title, 3);
  for (const item of page.elements) for (const line of linesOf(item)) {
    add(line.text, 1);
    const heading = /^(?:example|lesson|topic|problem)\s*\d*\s*[:·–-]\s*(?:solving\s+)?([\p{L} ]{3,32})$/iu.exec(clean(line.text));
    if (heading) scores.set(heading[1]!.toLowerCase(), 5);
  }
  return [...scores.keys()].filter(word => word.length <= 32 && !page.tags?.some(t => t.toLowerCase() === word))
    .sort((a,b) => scores.get(b)! - scores.get(a)!).slice(0, 3);
}

// Extractive TextRank over bounded sentence graphs. All output comes from the lesson.
function highlights(lines: string[]) {
  const sentences = [...new Set(lines.flatMap(line => line.split(/(?<=[.?!])\s+/u)))]
    .filter(text => text.length >= 12).slice(0, 96);
  const words = sentences.map(text => tokens(text.slice(0, 500)));
  const edges = words.map((a,i) => words.map((b,j) => {
    if (i === j || !a.size || !b.size) return 0;
    let shared = 0;
    for (const word of a) if (b.has(word)) shared++;
    return shared / Math.sqrt(a.size * b.size);
  }));
  const total = edges.map(row => row.reduce((sum, n) => sum + n, 0));
  let rank = sentences.map(() => 1);
  for (let iteration = 0; iteration < 12; iteration++) {
    rank = edges.map(row => 0.15 + 0.85 * row.reduce((sum, weight, j) => sum + weight * rank[j]! / (total[j] || 1), 0));
  }
  return sentences.map((_,i) => i).sort((a,b) => rank[b]! - rank[a]!).slice(0, 2)
    .sort((a,b) => a - b).map(i => sentences[i]!).join(' ');
}

export function draftStudyNotes(pages: WhiteboardPage[], instructions: ReadonlySet<string> = new Set()): StudyDraft {
  const topics = new Set<string>();
  const seen = new Set<string>();
  const formulas: string[] = [], examples: string[] = [], summary: string[] = [], homework: string[] = [];
  pages.forEach((page, i) => {
    const number = 'Slide ' + (i + 1);
    const lines = page.elements.flatMap(linesOf).map(line => ({ ...line, text: clean(line.text) }))
      .filter(line => line.text && !instructions.has(line.text));
    const tags = page.tags ?? [];
    for (const tag of tags) topics.add(tag.toLowerCase());
    if (!lines.length) return;
    const text: string[] = [];
    const math: string[] = [];
    for (const line of lines) {
      const value = line.text.replace(/^(?:solution|answer|result)\s*:\s*/i, '');
      if (line.formula || /[=≈≥≤∑∫√⇒→]|\\(?:frac|sqrt|sum|int)\b/u.test(value)) {
        math.push(value);
        if (!seen.has(searchable(value))) {
          formulas.push(number + ' — ' + value);
          seen.add(searchable(value));
        }
      } else text.push(value);
    }
    const descriptions = text.filter(value => !/^(?:example|lesson|topic|problem)\s*\d*\s*[:·–-]/i.test(value));
    const recap = highlights(descriptions.length ? descriptions : text);
    if (recap) summary.push(number + ' — ' + recap);
    const example = text.find(value => /\b(example|problem|exercise|proof)\b/i.test(value));
    const result = lines.find(line => /^(solution|answer|result|therefore|hence)\b/i.test(line.text));
    if (result || (example && math.length > 1)) {
      examples.push(number + ' — ' + (example ?? page.title) + ' · ' + (result?.text ?? math.at(-1)));
    }
    if (math.length) {
      const equation = math[0]!;
      const simple = /^(\d+)\s*([a-z])\s*([+-])\s*(\d+)\s*=\s*(-?\d+)$/i.exec(equation);
      if (simple && simple[1] !== '0' && Number.isSafeInteger(Number(simple[5]) + Number(simple[1]))) {
        homework.push('Solve ' + equation.replace(/-?\d+$/, String(Number(simple[5]) + Number(simple[1]))) + '. Check your answer by substitution. (' + number + ')');
      } else homework.push('Explain each part of “' + equation + '”. How would you check the result? (' + number + ')');
    } else if (recap) {
      homework.push('Give a new example that illustrates “' + (text[0] ?? page.title) + '”. Explain your reasoning. (' + number + ')');
    }
    if (!tags.length) {
      for (const word of topicTags({ ...page, elements: page.elements.filter(item => item.type !== 'text' || !instructions.has(item.text)) })) topics.add(word);
    }
  });
  return { summary: summary.join('\n'), topics: [...topics].slice(0, 10).join(', '), formulas: formulas.join('\n'),
    examples: examples.join('\n'), homework: homework.join('\n') };
}

export const studyFields = [
  ['summary', 'Lesson summary'], ['topics', 'Topics'], ['formulas', 'Formulas and equations'],
  ['examples', 'Worked examples'], ['homework', 'Practice questions']
] as const;

// Use the same PDF writer as the board. Canvas text supports the student's mathematical symbols.
export function renderStudyPages(draft: StudyDraft) {
  const canvas = document.createElement('canvas');
  canvas.width = 1190;
  canvas.height = 1684;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to prepare the study notes.');
  const output: Array<{ jpegDataUrl: string; width: number; height: number; pixels: { width: number; height: number } }> = [];
  let y = 0;
  const finish = () => output.push({ jpegDataUrl: canvas.toDataURL('image/jpeg', .95), width: 595, height: 842,
    pixels: { width: canvas.width, height: canvas.height } });
  const start = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0b7973';
    ctx.font = '600 25px sans-serif';
    ctx.fillText('Sapiovian    /    Study notes', 82, 90);
    ctx.fillText(String(output.length + 1), 1060, 90);
    ctx.fillRect(82, 116, 1026, 3);
    y = 145;
  };
  start();
  for (const [key, title] of studyFields) {
    const text = draft[key].trim();
    if (!text) continue;
    if (y > 1420) { finish(); start(); }
    ctx.fillStyle = '#123e3b';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText(title, 82, y += 56);
    ctx.fillStyle = '#203438';
    ctx.font = '28px sans-serif';
    const line = (value: string) => {
      if (y > 1550) {
        finish(); start();
        ctx.fillStyle = '#203438';
        ctx.font = '28px sans-serif';
      }
      ctx.fillText(value, 82, y += 42);
    };
    for (const paragraph of text.split(/\r?\n/)) {
      let part = '';
      for (const word of paragraph.split(/\s+/u)) {
        const next = part ? part + ' ' + word : word;
        if (ctx.measureText(next).width <= 1026) { part = next; continue; }
        if (part) line(part);
        part = '';
        for (const char of word) {
          if (ctx.measureText(part + char).width > 1026) { line(part); part = ''; }
          part += char;
        }
      }
      if (part) line(part);
      y += 8;
    }
  }
  if (y > 145) finish();
  return output;
}
