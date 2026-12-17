import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { checkLesson, lessonDraft } from './lesson-assistant';
import { quizView } from './teaching-studio';
import type { BoardQuizDocument as BoardQuiz } from '../database/schemas';
import { validateGroups } from './breakout-board';

describe('Teaching assistant', () => {
  it('checks exact rational results with signs, decimals and parentheses', () => {
    for (const [problem, answer] of [
      ['2x + 6 = 14', '4'], ['3(x - 1) = 2x + 4','x=7'], ['x/3 = 2/9','2/3'],
      ['-2x=7','-3.5'], ['0.1 + 0.2','0.3'], ['(2+3) × 4 ÷ 2','10'], ['1 - -2','3']
    ]) expect(checkLesson(problem!,answer!).check?.result).toBe('correct');
    expect(checkLesson('3x = 2','0.6667').check?.result).toBe('incorrect');
    expect(checkLesson('2x+6=14','').check?.detail).toBe('x = 4');
  });

  it('rejects nonlinear or ambiguous inputs without executing them or guessing a grade', () => {
    for (const problem of ['x*x=4', 'x=2=3','2/(x-1)=1', '1/0','2 2','NaN','2**10','1 + alert(3)','2x=2x','2x=2x+1']) {
      expect(checkLesson(problem,'2').check?.result).toBe('unknown');
    }
    expect(checkLesson('x + 2 = x + 3','').check?.detail).toBe('No solution.');
    expect(checkLesson('x - x = 0','').check?.detail).toMatch(/Every/);
  });

  it('bounds assistant input and provides useful offline suggestions', async () => {
    const url = process.env.WHITEBOARD_AI_URL;
    delete process.env.WHITEBOARD_AI_URL;
    try {
      await expect(lessonDraft('a',{ kind:'quiz', text:' ',count:2 })).rejects.toThrow(BadRequestException);
      await expect(lessonDraft('a',{ kind:'quiz', text:'test', count:11 })).rejects.toThrow(BadRequestException);
      await expect(lessonDraft('a',{ kind:'math', text:'1'.repeat(700) })).rejects.toThrow(BadRequestException);
      expect(await lessonDraft('a',{ kind:'quiz', text:'3x = 6',count:1 })).toMatchObject({
        source:'local', questions:[{ answer:'x = 2' }]
      });
    } finally { if (url !== undefined) process.env.WHITEBOARD_AI_URL = url; }
  });
});

describe('Class activity isolation', () => {
  it('returns only the learner’s own submission until the key is released', () => {
    const row: BoardQuiz = { _id: 'quiz', open:true, session:'class', items:[{question:'What is the capital?',answer:'Paris'}],
      responses: [{ name:'Ada', user:'one', answers:['Rome'] },{ name:'Ben', user:'two', answers:['London'] }] };
    const view = quizView(row,false,'one');
    expect(view).toEqual({id:'quiz',open:true,questions:['What is the capital?'],submitted:['Rome']});
    expect(quizView(row,true,'teacher').responses).toHaveLength(2);
    expect(quizView({...row,open:false},false,'two').key).toEqual(['Paris']);
    expect(quizView({...row,open:false},false,'two').responses).toBeUndefined();
  });

  it('requires distinct, enrolled members and unique team names', () => {
    const members = new Set(['one','two']);
    const a = { name:'Blue',members:['one'] };
    const b = { name:'Green',members:['two'] };
    for (const invalid of [[],[a,{...b,name:' BLUE '}],[a,{...b,members:['one']}],[{...b,members:[]}],[{...b,members:['other']}]]) {
      expect(() => validateGroups(invalid,members)).toThrow(BadRequestException);
    }
    const groups = validateGroups([a,b],members);
    expect(groups[0]!.id).not.toEqual(groups[1]!.id);
    expect(groups[0]!.snapshot.pages[0]!.elements).toEqual([]);
  });
});
