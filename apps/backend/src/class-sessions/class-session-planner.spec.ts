import { describe, it, expect } from '@jest/globals';
import { effectiveClassTimes, planClassSessions } from './class-session-planner';
import type { BatchScheduleMongoDocument } from '../database/schemas';

describe('class session calendar dates', () => {
  it('uses cancellations and individual overrides when checking a changed weekly plan', () => {
    const batch = { id: 'b', name: 'Class', startDate: new Date('2027-01-01'), endDate: new Date('2027-01-22') };
    const weekly = [{ dayOfWeek: 'THURSDAY', startTime: '10:00' }] as BatchScheduleMongoDocument[];
    const [first, second, third] = planClassSessions(batch, weekly);
    const moved = new Date('2027-01-14T18:00:00Z');
    const times = effectiveClassTimes(batch, weekly, [
      { ...first!, _id: first!.id, status: 'cancelled' },
      { ...second!, _id: second!.id, scheduledAt: moved, status: 'scheduled', individualScheduleOverride: true },
      { ...third!, _id: third!.id, scheduledAt: moved, status: 'scheduled' },
    ], true);
    expect(times.map(time => time.scheduledAt)).toEqual([moved, third!.scheduledAt]);
  });

  it('keeps the scheduled weekday and calendar date in session IDs across local UTC offsets', () => {
    const batch = { id: 'calendar', name: 'Calendar class', startDate: new Date('2026-10-26T00:00:00Z'), endDate: new Date('2026-11-01T00:00:00Z') };
    const sessions = planClassSessions(batch, [{ dayOfWeek: 'WEDNESDAY', startTime: '12:30' }] as BatchScheduleMongoDocument[]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.id).toBe('calendar-WEDNESDAY-2026-10-28');
    expect(sessions[0]!.scheduledAt.getUTCDay()).toBe(3);
    expect(sessions[0]!.scheduledAt.getUTCDate()).toBe(28);
    expect(sessions[0]!.scheduledAt.getUTCHours()).toBe(12);
    expect(sessions[0]!.scheduledAt.getUTCMinutes()).toBe(30);
  });
});
