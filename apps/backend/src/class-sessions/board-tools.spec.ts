import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import { validatePractice } from './practice-board';
import { convertPresentation } from './board-conversion';

describe('Practice board boundary', () => {
  const point = { x: 1, y: 3 };
  const sheet = (...elements: Record<string, unknown>[]): WhiteboardMemorySnapshot => ({
    schemaVersion: 1, pages: [{ id: 'q1', title: 'Sheet', tags: [], order: 0, elements }]
  });
  const pen = { type: 'stroke', id: 'pen', points: [point] };

  it('accepts a blank page and supported work', () => {
    validatePractice(sheet());
    validatePractice(sheet(pen, { id: 's', type: 'shape', shape: 'line', from: point, to: point },
      { id: 't', type: 'text', text: 'Note', position: point }, { id: 'e', type: 'equation', raw: '1+1', position: point }));
  });

  it('rejects duplicate ids, malformed paths, assets and extra pages', () => {
    const deck = sheet();
    deck.pages.push(...sheet().pages);
    const image = sheet();
    image.pages[0]!.background = { type: 'image' };
    for (const invalid of [deck, image, sheet(pen, pen), sheet({ ...pen, points: [] }),
      sheet({ ...pen, points: [{ x: null, y: 1 }] }), sheet({ id: 'image', type: 'image' })]) {
      expect(() => validatePractice(invalid)).toThrow(BadRequestException);
    }
  });

  it('rejects mismatched or truncated presentations before invoking the converter', async () => {
    for (const [originalname, body] of [['a.ppt', 'plain text'], ['b.pptx', 'PK'], ['c.pptx', 'PK\x03\x04document.xml'],
      ['d.pptx', 'PK\x03\x04[Content_Types].xml ppt/presentation.xml vbaProject.bin']]) {
      await expect(convertPresentation({ originalname: originalname!, mimetype: 'application/octet-stream',
        buffer: Buffer.from(body!), size: body!.length }, {} as ConfigService)).rejects.toThrow(BadRequestException);
    }
  });
});
