/** A release decision can restrict a configured service. It never supplies credentials. */
export const RELEASE_FEATURES = {
  studentRegistration: ['Student registration', 'New student accounts, including first-time social sign-up.'],
  teacherApplications: ['Teacher applications', 'New submissions and uploads. Staff can still review applications.'],
  teacherDiscovery: ['Teacher discovery', 'Public search, profiles, subject and location guides.'],
  googleLogin: ['Google sign-in', 'Google login and account linking on web and desktop.'],
  appleLogin: ['Apple sign-in', 'Apple login and account linking on web and desktop.'],
  liveClasses: ['Live classes', 'Start new classes. Active classes can continue.'],
  whiteboard: ['Live whiteboard', 'Collaborative editing and activities. Saved work stays available.'],
  whiteboardAI: ['Whiteboard assistant', 'Generate new lesson explanations and quiz drafts.'],
  recordings: ['Class recording', 'Start new recordings. Stop, playback and uploads stay available.'],
  bookings: ['Online bookings', 'New slots and reservations. Existing bookings stay accessible.'],
  payments: ['Online payments', 'New paid reservations and checkout. Refunds and settlement continue.'],
  payouts: ['Teacher payouts', 'New payout requests and account setup. Pending transfers stay accessible.'],
  promotions: ['Teacher promotions', 'New requests and purchases. Existing campaigns continue.'],
  currencies: ['Currency conversion', 'Display estimated conversions. Original prices and invoices stay unchanged.'],
  desktopDownloads: ['Desktop downloads', 'List installers for new users. Installed apps keep their update channel.'],
} as const;
export type ReleaseFeature = keyof typeof RELEASE_FEATURES;
export const RELEASE_KEYS = Object.keys(RELEASE_FEATURES) as ReleaseFeature[];

export const RELEASE_AUDIENCES = {
  everyone: 'Everyone', signedIn: 'Signed-in accounts', students: 'Students',
  teachers: 'Teachers', staff: 'Administrators', beta: 'Beta accounts only'
} as const;
export type ReleaseAudience = keyof typeof RELEASE_AUDIENCES;
export const GLOBAL_RELEASES: readonly ReleaseFeature[] = ['studentRegistration', 'googleLogin', 'appleLogin'];
export const RELEASE_PREREQUISITES: Partial<Record<ReleaseFeature, ReleaseFeature[]>> = { whiteboardAI: ['whiteboard'] };
export interface ReleaseRule {
  enabled: boolean;
  audience: ReleaseAudience;
  percentage: number;
  betaIds: string[];
  dependencies: ReleaseFeature[];
}
export interface ScheduledRelease {
  startsAt: string;
  endsAt?: string;
  rule: ReleaseRule;
}
export interface ReleasePlan {
  base: ReleaseRule;
  schedule?: ScheduledRelease;
}
export type ReleasePlans = Partial<Record<ReleaseFeature, ReleasePlan>>;
export interface ReleaseAccount {
  id: string;
  email: string;
}
export interface ReleasePreview extends ReleaseAccount {
  paused: ReleaseFeature[];
  revision: number;
}
export function defaultReleaseRule(enabled = true): ReleaseRule {
  return { enabled, audience: 'everyone', percentage: 100, betaIds: [], dependencies: [] };
}
export function activeRelease(plan: ReleasePlan, now: number): ReleaseRule {
  const slot = plan.schedule;
  return slot && now >= Date.parse(slot.startsAt) && (!slot.endsAt || now < Date.parse(slot.endsAt)) ? slot.rule : plan.base;
}
export function releaseSummary(rule: ReleaseRule): string {
  if (!rule.enabled) return 'Paused';
  const audience = rule.audience === 'beta' ? 'Beta accounts only' :
    (rule.percentage < 100 ? rule.percentage + '% of ' + RELEASE_AUDIENCES[rule.audience].toLowerCase() : RELEASE_AUDIENCES[rule.audience]);
  return audience + (rule.betaIds.length && rule.audience !== 'beta' ? ' + beta accounts' : '');
}

export interface PublicReleases {
  refreshAfterMs?: number;
  revision: number;
  paused: ReleaseFeature[];
}
export interface ReleaseChange {
  summary?: string;
  previousEnabled?: boolean;
  revision: number;
  feature: ReleaseFeature;
  enabled: boolean;
  reason: string;
  actor: string;
  changedAt: string;
  undoOf?: number;
}
export interface AdminReleases extends PublicReleases {
  plans: ReleasePlans;
  serverTime: string;
  betaAccounts: ReleaseAccount[];
  blockedBy: Partial<Record<ReleaseFeature, ReleaseFeature[]>>;
  environment: string;
  history: ReleaseChange[];
  setupRequired: ReleaseFeature[];
  canManage: boolean;
}
export interface ReleaseDecision {
  audience?: ReleaseAudience;
  percentage?: number;
  betaIds?: string[];
  dependencies?: ReleaseFeature[];
  startsAt?: string;
  endsAt?: string;
  cancelSchedule?: boolean;
  expectedRevision: number;
  feature: ReleaseFeature;
  enabled: boolean;
  reason: string;
  undoOf?: number;
}
