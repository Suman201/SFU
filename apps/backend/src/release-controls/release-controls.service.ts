import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger,
  OnApplicationBootstrap
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import {
  activeRelease, type ReleasePlan, type ReleaseRule, type ReleasePlans, type ReleasePreview, RELEASE_FEATURES, RELEASE_KEYS, type AdminReleases, type PublicReleases,
  type ReleaseDecision, type ReleaseFeature
} from '@native-sfu/contracts';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { RedisService } from '../redis/redis.service';
import { ReleasePausedException } from './release-paused.exception';

import { boardAllowed, nextPlan, planFor, resolveReleases, type Revision, type StoredRelease, type Viewer } from './release-policy';
import { requestViewer } from './release-viewer';

const channel = 'releases:invalidate';
const initial: StoredRelease = { revision: 0, paused: [] };

// Store exact beta membership only with the protected revision, separate from general audit readers.
function auditPlan(plan: ReleasePlan) {
  const describe = ({ betaIds, ...rule }: ReleaseRule) => ({ ...rule, betaCount: betaIds.length });
  return {
    base: describe(plan.base),
    ...(plan.schedule ? { schedule: { ...plan.schedule, rule: describe(plan.schedule.rule) } } : {})
  };
}

@Injectable()
export class ReleaseControls implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReleaseControls.name);
  private boardCache?: { expires: number; state: Promise<StoredRelease> };
  constructor(@InjectConnection() private readonly db: Connection, private readonly audit: AuditLogsService,
    private readonly redis: RedisService, private readonly config: ConfigService) {}

  // The unique, increasing _id is also the optimistic concurrency check. No seed or custom index is required.
  private get versions() { return this.db.db!.collection<Revision>('release_revisions'); }

  async onApplicationBootstrap() {
    try { await this.redis.subscribe(channel, () => { this.boardCache = undefined; }); }
    catch { this.logger.warn('Release notifications unavailable. Board controls will refresh on expiry.'); }
  }

  private async read(): Promise<StoredRelease> {
    return (await this.versions.findOne({}, {
      sort: { _id: -1 }, projection: { paused: 1, revision: 1, plans: 1 }
    })) ?? initial;
  }

  async snapshot(viewer?: Viewer | null): Promise<PublicReleases> {
    const state = await this.read();
    const now = Date.now();
    const targeted = Object.values(state.plans ?? {}).some(plan => activeRelease(plan, now).audience !== 'everyone');
    // Explicit null always means the anonymous public index, even for an authenticated caller.
    const account = viewer === undefined && targeted ? await requestViewer() : viewer;
    return resolveReleases(state, now, account ?? undefined).result;
  }

  // Share policy data only. A participant's eligibility must never be cached for another socket.
  async requireBoard(viewer?: Viewer) {
    const now = Date.now();
    if (!this.boardCache || now >= this.boardCache.expires)
      this.boardCache = { expires: now + 2000, state: this.read() };
    const state = await this.boardCache.state;
    if (!boardAllowed(state, Date.now(), viewer)) throw new ReleasePausedException('whiteboard');
  }

  private get users() { return this.db.db!.collection('users'); }
  private async accounts(ids: string[]) {
    if (!ids.length) return [];
    const users = await this.users.find({
      _id: { $in: ids.map(id => new Types.ObjectId(id)) }, status: 'active', disabled: { $ne: true }, deletedAt: { $exists: false }
    }, { projection: { email: 1 } }).toArray();
    return users.map(user => ({ id: user._id.toString(), email: String(user.email) }));
  }

  async account(actor: AuthenticatedUser, email: string): Promise<ReleasePreview> {
    if (!actor.roles.includes('SUPER_ADMIN')) throw new ForbiddenException('Only super admins can inspect account access.');
    const user = await this.users.findOne({
      email: email.trim().toLowerCase(), status: 'active', disabled: { $ne: true }, deletedAt: { $exists: false }
    }, { projection: { email: 1, roles: 1 } });
    if (!user) throw new BadRequestException('No active account matches that email.');
    const id = user._id.toString();
    const result = await this.snapshot({ id, roles: user.roles?.length ? user.roles : ['STUDENT'] });
    return { id, email: user.email, revision: result.revision, paused: result.paused };
  }

  private check(state: PublicReleases, features: ReleaseFeature[]) {
    const blocked = features.find(key => state.paused.includes(key));
    if (blocked) throw new ReleasePausedException(blocked);
  }

  async require(...features: ReleaseFeature[]) { this.check(await this.snapshot(), features); }

  private setupRequired(): ReleaseFeature[] {
    const configured = (key: string) => Boolean(this.config.get(key));
    const stripe = configured('STRIPE_SECRET_KEY');
    const payments = configured('payments.enabled');
    const available: Partial<Record<ReleaseFeature, boolean>> = {
      googleLogin: configured('socialAuth.google.enabled'), appleLogin: configured('socialAuth.apple.enabled'),
      bookings: configured('BOOKINGS_ENABLED'),
      payments: payments || (stripe && (configured('STRIPE_WEBHOOK_SECRET') || configured('promotions.webhookSecret'))),
      payouts: payments && configured('payments.stripe.connectEnabled'),
      promotions: configured('promotions.enabled') && configured('promotions.webhookSecret') && stripe,
      desktopDownloads: configured('desktopDistribution.manifestPath') &&
        !!this.config.get<string[]>('desktopDistribution.downloadOrigins')?.length,
      whiteboardAI: !!process.env.WHITEBOARD_AI_URL?.trim() && !!process.env.WHITEBOARD_AI_MODEL?.trim()
    };
    return RELEASE_KEYS.filter(key => available[key] === false);
  }

  async dashboard(actor: AuthenticatedUser): Promise<AdminReleases> {
    const canManage = actor.roles.includes('SUPER_ADMIN');
    if (!canManage && !(actor.roles.includes('ADMIN') && actor.permissions.includes('admin:releases:read')))
      throw new ForbiddenException('Release access required.');
    const rows = await this.versions.find({}).sort({ _id: -1 }).limit(50).toArray();
    const now = Date.now();
    const state = rows[0] ?? initial;
    const { result, blockedBy } = resolveReleases(state, now, undefined, true);
    const plans: ReleasePlans = {};
    const ids = new Set<string>();
    for (const key of RELEASE_KEYS) {
      const plan = planFor(state, key);
      const slot = plan.schedule;
      // Flatten completed windows on display. Persisted snapshots remain intact for undo.
      plans[key] = slot && (slot.endsAt ? Date.parse(slot.endsAt) : Date.parse(slot.startsAt)) <= now
        ? { base: activeRelease(plan, now) } : plan;
      for (const rule of [plans[key].base, plans[key].schedule?.rule]) {
        if (!rule) continue;
        if (canManage) rule.betaIds.forEach(id => ids.add(id));
        else rule.betaIds = [];
      }
    }
    return {
      ...result, environment: this.config.get<string>('app.nodeEnv') ?? 'development',
      setupRequired: this.setupRequired(), canManage, plans, serverTime: new Date(now).toISOString(),
      betaAccounts: await this.accounts([...ids]), blockedBy,
      history: rows.map(({ revision, feature, enabled, reason, changedAt, actor, undoOf, summary, previousEnabled }) =>
        ({ revision, feature, enabled, reason, changedAt, actor, undoOf, summary, previousEnabled }))
    };
  }

  async change(actor: AuthenticatedUser, input: ReleaseDecision) {
    if (!actor.roles.includes('SUPER_ADMIN')) throw new ForbiddenException('Only a super admin can change releases.');
    const previous = await this.versions.findOne({}, { sort: { _id: -1 } });
    const state = previous ?? initial;
    const before = input.undoOf === undefined ? undefined : state.revision === 1 ? initial :
      await this.versions.findOne({ _id: state.revision - 1 }) ?? undefined;
    const now = Date.now();
    const next = nextPlan(state, input, now, previous ?? undefined, before);
    if (input.betaIds?.length && (await this.accounts(input.betaIds)).length !== input.betaIds.length)
      throw new BadRequestException('Choose active beta accounts.');
    const revision = state.revision + 1;
    const paused = resolveReleases({ ...state, plans: next.plans }, now, undefined, true).result.paused;
    const row: Revision = {
      _id: revision, revision, paused, ...next, actor: actor.email, changedAt: new Date(now).toISOString(),
      reason: input.reason.trim(), feature: input.feature, enabled: input.enabled,
      ...(input.undoOf === undefined ? {} : { undoOf: input.undoOf })
    };
    try {
      await this.audit.transaction(async session => {
        await this.versions.insertOne(row, { session });
        await this.audit.record({
          actor, action: row.undoOf ? 'admin.release.rolled_back' : 'admin.release.changed',
          resourceType: 'release', resourceId: row.feature, resourceLabel: RELEASE_FEATURES[row.feature][0],
          before: auditPlan(planFor(state, row.feature)), after: auditPlan(planFor(row, row.feature)),
          metadata: { reason: row.reason, revision: row.revision, undoOf: row.undoOf, summary: row.summary }
        }, session);
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new ConflictException('Release settings changed. Refresh and review the latest version.');
      throw error;
    }
    this.boardCache = undefined;
    try { await this.redis.publish(channel, revision); }
    catch { this.logger.warn('Board nodes will pick up the new release on cache expiry.'); }
    return this.dashboard(actor);
  }
}
