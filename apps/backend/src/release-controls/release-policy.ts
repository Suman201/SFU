import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  activeRelease, defaultReleaseRule, GLOBAL_RELEASES, RELEASE_AUDIENCES, RELEASE_KEYS,
  RELEASE_PREREQUISITES, releaseSummary, type PublicReleases, type ReleaseChange, type ReleaseDecision,
  type ReleaseFeature, type ReleasePlan, type ReleasePlans, type ReleaseRule
} from '@native-sfu/contracts';

export interface Viewer { id: string; roles: string[] }
export interface Revision extends ReleaseChange {
  _id: number;
  paused: ReleaseFeature[];
  plans?: ReleasePlans;
}
export type StoredRelease = PublicReleases & { plans?: ReleasePlans };

export function planFor(state: StoredRelease, key: ReleaseFeature): ReleasePlan {
  return state.plans?.[key] ?? { base: defaultReleaseRule(!state.paused.includes(key)) };
}

export function bucket(key: ReleaseFeature, id: string): number {
  // Stable when the percentage, user role or release revision changes.
  return createHash('sha256').update('sfu:release:v1:' + key + ':' + id).digest().readUInt32BE(0) % 100;
}

function eligible(key: ReleaseFeature, rule: ReleaseRule, viewer?: Viewer): boolean {
  if (!rule.enabled) return false;
  if (rule.audience === 'everyone') return true;
  if (!viewer) return false;
  if (rule.betaIds.includes(viewer.id)) return true;
  const roles = viewer.roles;
  const matches = rule.audience === 'signedIn' ||
    (rule.audience === 'students' && roles.includes('STUDENT')) ||
    (rule.audience === 'teachers' && roles.includes('TEACHER')) ||
    (rule.audience === 'staff' && roles.some(role => role === 'ADMIN' || role === 'SUPER_ADMIN'));
  return matches && (rule.percentage === 100 || bucket(key, viewer.id) < rule.percentage);
}

export function prerequisites(key: ReleaseFeature, rule: ReleaseRule): ReleaseFeature[] {
  return [...(RELEASE_PREREQUISITES[key] ?? []), ...rule.dependencies];
}

// Cursor and drawing messages only need the board's dependency chain.
export function boardAllowed(state: StoredRelease, now: number, viewer?: Viewer): boolean {
  const checked = new Set<ReleaseFeature>();
  function allowed(key: ReleaseFeature): boolean {
    if (checked.has(key)) return true;
    const rule = activeRelease(planFor(state, key), now);
    if (!eligible(key, rule, viewer)) return false;
    checked.add(key);
    return prerequisites(key, rule).every(allowed);
  }
  return allowed('whiteboard');
}

// Evaluate each edge against the same account, database revision and server instant.
export function resolveReleases(state: StoredRelease, now: number, viewer?: Viewer, admin = false) {
  const paused = new Set<ReleaseFeature>();
  let delay = Infinity;
  const parents = new Map<ReleaseFeature, ReleaseFeature[]>();
  const blockedBy: Partial<Record<ReleaseFeature, ReleaseFeature[]>> = {};
  for (const key of RELEASE_KEYS) {
    const plan = planFor(state, key);
    const rule = activeRelease(plan, now);
    if (admin ? !rule.enabled : !eligible(key, rule, viewer)) paused.add(key);
    parents.set(key, prerequisites(key, rule));
    for (const time of [plan.schedule?.startsAt, plan.schedule?.endsAt]) {
      if (time && Date.parse(time) > now) delay = Math.min(delay, Date.parse(time) - now);
    }
  }
  const unavailable = new Set(paused);
  for (let i = 0; i < RELEASE_KEYS.length; i++) {
    const size = unavailable.size;
    for (const [key, deps] of parents) if (deps.some(dep => unavailable.has(dep))) unavailable.add(key);
    if (size === unavailable.size) break;
  }
  for (const [key, deps] of parents) {
    const blocked = deps.filter(dep => unavailable.has(dep));
    if (blocked.length) blockedBy[key] = blocked;
  }
  const result: PublicReleases = {
    revision: state.revision, paused: [...(admin ? paused : unavailable)],
    ...(delay <= 30000 ? { refreshAfterMs: delay } : {})
  };
  return { result, blockedBy };
}

function rejectCycles(plans: ReleasePlans, now: number) {
  const seen = new Set<ReleaseFeature>();
  const visiting = new Set<ReleaseFeature>();
  function visit(key: ReleaseFeature) {
    if (visiting.has(key)) throw new BadRequestException('This dependency creates a cycle. Check current and scheduled rules.');
    if (seen.has(key)) return;
    visiting.add(key);
    const plan = plans[key];
    const slot = plan?.schedule;
    const activeWindow = slot && (slot.endsAt ? Date.parse(slot.endsAt) : Date.parse(slot.startsAt)) > now;
    const base = plan && !activeWindow ? activeRelease(plan, now) : plan?.base;
    for (const parent of [...(RELEASE_PREREQUISITES[key] ?? []), ...(base?.dependencies ?? []),
      ...(activeWindow ? slot.rule.dependencies : [])]) visit(parent);
    visiting.delete(key);
    seen.add(key);
  }
  RELEASE_KEYS.forEach(visit);
}

function makeRule(input: ReleaseDecision, current: ReleaseRule): ReleaseRule {
  const audience = input.audience ?? current.audience;
  const percentage = input.percentage ?? current.percentage;
  const betaIds = [...(input.betaIds ?? current.betaIds)].sort();
  const dependencies = [...(input.dependencies ?? current.dependencies)].sort();
  if (!Object.hasOwn(RELEASE_AUDIENCES, audience) || !Number.isInteger(percentage) || percentage < 1 || percentage > 100)
    throw new BadRequestException('Choose a valid audience and a percentage from 1 to 100.');
  if (new Set(betaIds).size !== betaIds.length || betaIds.length > 100 || betaIds.some(id => !/^[a-f0-9]{24}$/.test(id)))
    throw new BadRequestException('Choose up to 100 distinct beta accounts.');
  if (audience === 'beta' && !betaIds.length) throw new BadRequestException('Add at least one beta account.');
  if ((audience === 'everyone' && betaIds.length) || (['everyone', 'beta'].includes(audience) && percentage !== 100))
    throw new BadRequestException('Percentage rollouts require a signed-in audience.');
  if (GLOBAL_RELEASES.includes(input.feature) && (audience !== 'everyone' || dependencies.length))
    throw new BadRequestException('This feature is evaluated before sign-in and requires a global rule.');
  if (new Set(dependencies).size !== dependencies.length || dependencies.some(dep => !RELEASE_KEYS.includes(dep) ||
    RELEASE_PREREQUISITES[input.feature]?.includes(dep))) throw new BadRequestException('Choose distinct optional dependencies.');
  return { enabled: input.enabled, audience, percentage, betaIds, dependencies };
}

function instant(value: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString() !== (value.includes('.') ? value : value.replace('Z', '.000Z')))
    throw new BadRequestException('Supply a valid UTC date and time.');
  return new Date(value).toISOString();
}

export function nextPlan(state: StoredRelease, input: ReleaseDecision, now: number, previous?: ReleaseChange, before?: StoredRelease) {
  if (state.revision !== input.expectedRevision)
    throw new ConflictException('Release settings changed. Refresh and review the latest version.');
  if (!RELEASE_KEYS.includes(input.feature) || typeof input.enabled !== 'boolean' ||
    input.reason.trim().length < 5 || input.reason.length > 400) throw new BadRequestException('Check the feature, decision and reason.');
  const old = planFor(state, input.feature);
  const current = activeRelease(old, now);
  const hasSettings = [input.audience, input.percentage, input.betaIds, input.dependencies, input.startsAt, input.endsAt]
    .some(value => value !== undefined);
  let plan: ReleasePlan;
  let summary: string;
  if (input.undoOf !== undefined) {
    if (!previous || previous.revision !== state.revision || previous.feature !== input.feature ||
      input.undoOf !== state.revision || !before || before.revision !== state.revision - 1 ||
      input.enabled !== (previous.previousEnabled ?? !previous.enabled) || input.cancelSchedule || hasSettings)
      throw new ConflictException('Only the latest decision can be undone without edits.');
    plan = planFor(before, input.feature);
    summary = 'Restored previous settings';
  } else if (input.cancelSchedule) {
    if (!old.schedule || hasSettings || input.enabled !== old.base.enabled ||
      (old.schedule.endsAt && Date.parse(old.schedule.endsAt) <= now) ||
      (!old.schedule.endsAt && Date.parse(old.schedule.startsAt) <= now))
      throw new ConflictException('This schedule is no longer pending or active.');
    plan = { base: old.base };
    summary = 'Schedule cancelled';
  } else {
    const rule = makeRule(input, current);
    if (input.endsAt !== undefined && input.startsAt === undefined)
      throw new BadRequestException('A scheduled end requires a start time.');
    if (input.startsAt !== undefined) {
      const startsAt = instant(input.startsAt);
      const endsAt = input.endsAt === undefined ? undefined : instant(input.endsAt);
      if (Date.parse(startsAt) <= now || (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)))
        throw new BadRequestException('Choose a future start and a later end.');
      plan = { base: current, schedule: { startsAt, ...(endsAt ? { endsAt } : {}), rule } };
      summary = releaseSummary(rule) + ' from ' + startsAt + (endsAt ? ' until ' + endsAt : '');
    } else {
      plan = { base: rule };
      summary = releaseSummary(rule);
    }
    if (JSON.stringify(plan) === JSON.stringify(old)) throw new ConflictException('This setting is already in effect.');
  }
  const plans = { ...state.plans, [input.feature]: plan };
  rejectCycles(plans, now);
  return { plans, summary, previousEnabled: current.enabled };
}
