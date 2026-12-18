import { describe, expect, it } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { RELEASE_KEYS, type ReleaseDecision } from '@native-sfu/contracts';
import { boardAllowed, bucket, nextPlan, resolveReleases, type StoredRelease } from './release-policy';
import { adminPermissionForRequest } from '../rbac/admin-access';

describe('Release controls', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const initial: StoredRelease = { paused: [], revision: 0 };
  const input: ReleaseDecision = { feature: 'bookings', expectedRevision: 0, enabled: false, reason: 'Pause new reservations' };
  const student = { id: 'a'.repeat(24), roles: ['STUDENT'] };
  const teacher = { id: 'b'.repeat(24), roles: ['TEACHER'] };
  function apply(change: Partial<ReleaseDecision>, state = initial): StoredRelease {
    const decision = { ...input, expectedRevision: state.revision, ...change };
    const { plans } = nextPlan(state, decision, now);
    return { ...state, revision: state.revision + 1, plans };
  }
  const paused = (state: StoredRelease, at = now, viewer?: typeof student) => resolveReleases(state, at, viewer).result.paused;

  it('requires explicit read permission or super admin write access', () => {
    expect(adminPermissionForRequest('GET', '/api/v1/admin/releases')).toBe('admin:releases:read');
    expect(adminPermissionForRequest('POST', '/api/v1/admin/releases')).toBe('super-admin');
    expect(adminPermissionForRequest('POST', '/api/v1/admin/releases/account')).toBe('super-admin');
  });

  it('can undo every switch, including revisions written before rollouts', () => {
    for (const feature of RELEASE_KEYS) {
      const changed = apply({ feature });
      expect(paused(changed)).toContain(feature);
      const legacy = { revision: 1, paused: [feature] };
      const undo = nextPlan(legacy, { ...input, feature, enabled: true, expectedRevision: 1, undoOf: 1 }, now,
        { ...input, feature, revision: 1, actor: 'admin', changedAt: 'today' }, initial);
      expect(paused({ ...legacy, plans: undo.plans })).toEqual([]);
    }
  });

  it('rejects stale decisions, invalid rollbacks, empty reasons and unknown keys', () => {
    expect(() => apply({ enabled: true })).toThrow(ConflictException);
    expect(() => apply({ expectedRevision: 1 })).toThrow(ConflictException);
    expect(() => apply({ undoOf: 1 })).toThrow(ConflictException);
    expect(() => apply({ reason: '       ' })).toThrow(BadRequestException);
    expect(() => apply({ feature: '__proto__' } as unknown as ReleaseDecision)).toThrow(BadRequestException);
  });

  it('keeps audience and beta access separate from the permission to perform an operation', () => {
    const staff = { id: 'c'.repeat(24), roles: ['SUPER_ADMIN'] };
    const limit = apply({ enabled: true, audience: 'teachers', betaIds: [student.id] });
    expect(paused(limit)).toContain('bookings');
    for (const viewer of [student, teacher]) expect(paused(limit, now, viewer)).toEqual([]);
    expect(paused(limit, now, staff)).toContain('bookings');
    expect(paused(apply({}, limit), now, student)).toContain('bookings');
    const beta = apply({ enabled: true, audience: 'beta', betaIds: [student.id] });
    expect(paused(beta, now, teacher)).toContain('bookings');
    expect(paused(beta, now, student)).toEqual([]);
    expect(paused(apply({ enabled: true, audience: 'staff' }), now, staff)).toEqual([]);
  });

  it('keeps existing accounts in the rollout when the percentage increases', () => {
    const group = (percentage: number) => apply({ enabled: true, audience: 'signedIn', percentage });
    const small = group(10), large = group(30);
    let included = 0;
    for (let index = 0; index < 400; index++) {
      const user = { ...student, id: String(index) };
      const allowed = !paused(small, now, user).includes('bookings');
      expect(allowed).toBe(bucket('bookings', user.id) < 10);
      if (allowed) {
        included++;
        expect(paused(large, now, user)).toEqual([]);
      }
    }
    expect(included).toBeGreaterThan(10);
    expect(included).toBeLessThan(80);
  });

  it('checks scheduled boundaries, expiry, cancellation and replacement without a worker', () => {
    const schedule = { startsAt: new Date(now + 1000).toISOString(), endsAt: new Date(now + 2000).toISOString() };
    const limited = apply({ enabled: true, audience: 'students' });
    const plan = apply(schedule, limited);
    expect(resolveReleases(plan, now, student).result.refreshAfterMs).toBe(1000);
    expect(paused(plan, now + 999, student)).toEqual([]);
    expect(paused(plan, now + 1000, student)).toContain('bookings');
    expect(paused(plan, now + 2000, student)).toEqual([]);
    expect(paused(plan, now + 2000, teacher)).toContain('bookings');
    expect(paused(apply({ cancelSchedule: true, enabled: true }, plan), now + 1000, student)).toEqual([]);
    expect(paused(apply({}, plan), now + 3000, student)).toContain('bookings');
    const permanent = apply({ startsAt: schedule.startsAt });
    expect(paused(permanent, now + 1000000)).toContain('bookings');
  });

  it('requires the full dependency chain for the same viewer and blocks future cycles', () => {
    const root = apply({ feature: 'whiteboard', enabled: true, audience: 'teachers' });
    const child = apply({ enabled: true, dependencies: ['whiteboardAI'] }, root);
    expect(paused(child, now, student)).toEqual(expect.arrayContaining(['whiteboard', 'whiteboardAI', 'bookings']));
    expect(paused(child, now, teacher)).toEqual([]);
    expect(() => apply({ feature: 'whiteboard', dependencies: ['bookings'], startsAt: new Date(now + 1000).toISOString() }, child)).toThrow(/cycle/);
    expect(() => apply({ dependencies: ['bookings'] })).toThrow(/cycle/);
  });

  it('drops obsolete schedule edges and evaluates board dependencies per socket', () => {
    const startsAt = new Date(now + 1000).toISOString();
    const scoped = apply({ feature: 'liveClasses', audience: 'teachers', enabled: true });
    const prior = apply({ feature: 'whiteboard', dependencies: ['liveClasses'], enabled: true }, scoped);
    const staged = apply({ feature: 'whiteboard', dependencies: [], enabled: true, startsAt }, prior);
    expect(boardAllowed(staged, now, student)).toBe(false);
    expect(boardAllowed(staged, now, teacher)).toBe(true);
    expect(boardAllowed(staged, now + 1000, student)).toBe(true);
    const reversed = { ...input, feature: 'liveClasses' as const, expectedRevision: staged.revision, dependencies: ['whiteboard' as const] };
    expect(() => nextPlan(staged, reversed, now)).toThrow(/cycle/);
    expect(() => nextPlan(staged, reversed, now + 1000)).not.toThrow();
  });

  it('rejects invalid settings, pre-auth targeting and ambiguous dates', () => {
    for (const change of [
      { audience: 'beta' }, { percentage: 15 }, { audience: 'students', percentage: 0 },
      { audience: 'teachers', percentage: 101 }, { feature: 'googleLogin', audience: 'teachers' },
      { feature: 'studentRegistration', dependencies: ['bookings'] }, { betaIds: [student.id, student.id] },
      { startsAt: '2030-02-30T12:00:00Z' }, { startsAt: '2030-11-30T12:00' }, { endsAt: '2030-11-30T12:00:00Z' },
      { startsAt: '2026-12-01T11:00:00Z' }, { startsAt: '2030-12-01T12:00:00Z', endsAt: '2030-12-01T11:00:00Z' }
    ] as Partial<ReleaseDecision>[]) expect(() => apply(change)).toThrow(BadRequestException);
  });
});
