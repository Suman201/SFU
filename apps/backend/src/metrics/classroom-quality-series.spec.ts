import { Gauge } from 'prom-client';
import { ClassroomQualitySeries } from './classroom-quality-series';

describe('classroom quality metrics', () => {
  it('removes only departed participants, then closed rooms and abandoned samples', async () => {
    const samples = new ClassroomQualitySeries();
    const gauge = new Gauge({ name: 'sample', help: 'test', labelNames: ['room', 'member'], registers: [] });
    const put = (roomId: string, participantId: string) =>
      samples.set({ roomId, participantId }, gauge, 1, roomId, participantId);
    const values = async () => (await gauge.get()).values.map(entry => entry.labels.member);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(0);
    try {
      put('first', 'teacher');
      put('first', 'student');
      put('second', 'teacher');
      samples.removeParticipant('first', 'teacher');
      expect(await values()).toEqual(['student', 'teacher']);
      samples.removeRoom('first');
      expect(await values()).toEqual(['teacher']);
      put('first', 'late');
      clock.mockReturnValue(240_000);
      put('second', 'teacher');
      samples.prune(300_000);
      expect(await values()).toEqual(['teacher']);
      samples.prune(540_000);
      expect(await values()).toEqual([]);
    } finally {
      clock.mockRestore();
    }
  });
});
