import type { LiveClassSettings } from './live-settings.js';

export interface ProfileCredential {
  title: string;
  issuer?: string;
  year?: string;
}

export interface ProfileExperience {
  role: string;
  organization?: string;
  period?: string;
  summary?: string;
}

export interface ProfileSocialLink {
  label: string;
  url: string;
}

export interface ProfileBatchAssociation {
  id: string;
  title: string;
  subject?: string;
  teacherId?: string;
  teacherName?: string;
  schedule?: string;
  durationMinutes?: number;
  enrolledCount?: number;
  placesAvailable?: number;
  capacity?: number;
  feeAmount?: number;
  feeMinor?: number;
  feeCurrency?: import("./money.js").CurrencyCode;
  startsAt?: string;
  status?: string;
}

export type TeacherPublicContentItemType = 'gallery' | 'demo_class';
export type TeacherPublicContentMediaType =
  | 'image'
  | 'video'
  | 'pdf'
  | 'document'
  | 'slides'
  | 'link';
export type TeacherPublicContentPublishStatus =
  | 'draft'
  | 'published'
  | 'unpublished';
export type TeacherPromotionStatus =
  | 'requested'
  | 'scheduled'
  | 'active'
  | 'paused'
  | 'expired'
  | 'cancelled'
  | 'rejected';
export type TeacherPromotionPlacement =
  | 'marketplace_featured'
  | 'search_boost'
  | 'profile_badge';
export const PROMOTION_CURRENCY = 'EUR';
export const PROMOTION_FEES_CENTS: Record<TeacherPromotionPlacement, number> = {
  marketplace_featured: 2900,
  search_boost: 1500,
  profile_badge: 500,
};
export type TeacherPromotionBillingStatus =
  | 'not_required'
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refunded'
  | 'manual';

export interface TeacherPublicContentItem {
  contentId: string;
  teacherId: string;
  itemType: TeacherPublicContentItemType;
  title: string;
  description?: string;
  mediaType: TeacherPublicContentMediaType;
  thumbnailUrl?: string;
  publicUrl?: string;
  externalUrl?: string;
  tags: string[];
  topics: string[];
  sortOrder: number;
  publishStatus: TeacherPublicContentPublishStatus;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherPublicContentListResponse {
  items: TeacherPublicContentItem[];
}

export interface PublicTeacherListItem {
  /** Omitted until a summary of published learner reviews is available. */
  reviewSummary?: { averageRating: number | null; reviewCount: number };
  promotionTracking?: import('./promotions.js').PromotionTracking;
  introVideoUploaded?: boolean;
  introVideoDurationSeconds?: number;
  introVideoUrl?: string;
  teachingAreas?: import('./teaching-catalog.js').TeacherTeachingArea[];
  teacherSubjectIds?: string[];
  curriculumIds?: string[];
  teachingCountries?: string[];
  learnerAgeGroups?: string[];
  teachingLevels?: string[];
  teacherId: string;
  displayName: string;
  headline?: string;
  avatarUrl?: string;
  location?: string;
  timezone?: string;
  availability?: string;
  skills: string[];
  languages: string[];
  highlightedCredential?: ProfileCredential;
  activePublicBatchCount: number;
  nextPublicBatchStartAt?: string;
  galleryCount: number;
  demoClassCount: number;
  promoted: boolean;
  promotionPlacement?: TeacherPromotionPlacement;
  promotionLabel?: string;
}

/** Stable public guide keys. Keep free-text searches separate from these curated matches. */
export const SUBJECT_GUIDES = [
  'mathematics', 'english', 'coding', 'python', 'physics', 'chemistry', 'biology', 'french'
] as const;
export const MARKET_GUIDES = {
  'united-kingdom': 'GB', germany: 'DE', france: 'FR', spain: 'ES', italy: 'IT', ireland: 'IE'
} as const;
export type SubjectGuide = typeof SUBJECT_GUIDES[number];
export type MarketGuide = keyof typeof MARKET_GUIDES;
export type TeacherGuide = SubjectGuide | MarketGuide;

export interface PublicTeacherListQuery {
  guide?: string;
  subjectId?: string;
  categoryId?: string;
  levelId?: string;
  languageId?: string;
  q?: string;
  skill?: string;
  topic?: string;
  subject?: string;
  language?: string;
  availability?: string;
  /** IANA zone for time-of-day and weekend filters. Defaults to UTC. */
  timeZone?: string;
  page?: number;
  limit?: number;
}

export interface PublicTeacherListResponse {
  teachers: PublicTeacherListItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface TeacherPromotion {
  checkoutOrderId?: string;
  promotionId: string;
  teacherId: string;
  teacherName?: string;
  status: TeacherPromotionStatus;
  placement: TeacherPromotionPlacement;
  startsAt: string;
  endsAt: string;
  requestedByUserId: string;
  approvedByUserId?: string;
  cancelledByUserId?: string;
  billingStatus: TeacherPromotionBillingStatus;
  feeCents?: number;
  currency?: string;
  paymentConfirmedAt?: string;
  paymentConfirmedByUserId?: string;
  paymentReference?: string;
  reason?: string;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherPromotionRequest {
  placement: TeacherPromotionPlacement;
  quotedFeeCents?: number;
  startsAt: string;
  endsAt: string;
  reason?: string;
  paymentReference?: string;
}

export interface AdminTeacherPromotionUpdateRequest {
  startsAt?: string;
  endsAt?: string;
  billingStatus?: TeacherPromotionBillingStatus;
  paymentReference?: string;
  adminNote?: string;
  reason?: string;
}

export interface ConfirmPromotionPaymentRequest {
  feeCents: number;
  paymentReference: string;
}

export function promotionPaymentLabel(promotion: TeacherPromotion): string {
  if (promotion.billingStatus === 'refunded') return 'Refunded';
  if (promotion.billingStatus === 'failed') return 'Payment failed';
  if (promotion.billingStatus === 'paid' && promotion.paymentConfirmedAt) return 'Payment confirmed';
  if (promotion.feeCents === undefined) return 'Payment unverified';
  return 'Awaiting payment';
}

export function promotionStatusLabel(promotion: TeacherPromotion): string {
  const confirmed = !!promotion.paymentConfirmedAt && promotion.billingStatus === 'paid';
  if (promotion.status === 'requested' && confirmed) return 'Awaiting approval';
  if (!confirmed && (promotion.status === 'scheduled' || promotion.status === 'active')) return 'Awaiting payment verification';
  return promotion.status;
}

export interface TeacherPromotionListQuery {
  status?: TeacherPromotionStatus | 'all';
  placement?: TeacherPromotionPlacement | 'all';
  teacherId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface TeacherPromotionListResponse {
  items: TeacherPromotion[];
  /** Server-relative delay until a campaign can enter, leave or change status in this view. */
  refreshAfterMs?: number;
  page: number;
  limit: number;
  total: number;
}

export interface CreateTeacherPublicContentRequest {
  itemType: TeacherPublicContentItemType;
  title: string;
  description?: string;
  mediaType: TeacherPublicContentMediaType;
  externalUrl?: string;
  tags?: string[];
  topics?: string[];
  sortOrder?: number;
}

export interface UpdateTeacherPublicContentRequest {
  title?: string;
  description?: string;
  mediaType?: TeacherPublicContentMediaType;
  externalUrl?: string;
  tags?: string[];
  topics?: string[];
  sortOrder?: number;
}

export type ProfileThemePreference = 'system' | 'light' | 'dark';

export interface ProfileNotificationSettings {
  email: boolean;
  classReminders: boolean;
  chatMessages: boolean;
  announcements: boolean;
  recordingReady: boolean;
}

export interface ProfilePrivacySettings {
  showEmailOnPublicProfile: boolean;
  allowTeacherMessages: boolean;
}

export interface ProfileSettings {
  theme: ProfileThemePreference;
  locale: string;
  notifications: ProfileNotificationSettings;
  privacy: ProfilePrivacySettings;
  liveClassDefaults?: LiveClassSettings;
}

export interface ProfileUser {
  introVideoUploaded?: boolean;
  introVideoDurationSeconds?: number;
  introVideoUrl?: string;
  assessmentResponses?: import('./teaching-catalog.js').TutorAssessmentResponse[];

  teachingAreas?: import('./teaching-catalog.js').TeacherTeachingArea[];
  teacherSubjectIds?: string[];
  curriculumIds?: string[];
  teachingCountries?: string[];
  learnerAgeGroups?: string[];
  teachingLevels?: string[];

  id: string;
  email: string;
  phone?: string;
  roles: string[];
  primaryRole: 'teacher' | 'student';
  displayName: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string;
  coverImageUrl?: string;
  location?: string;
  timezone?: string;
  languages: string[];
  skills: string[];
  credentials: ProfileCredential[];
  education: ProfileCredential[];
  experience: ProfileExperience[];
  socialLinks: ProfileSocialLink[];
  availability?: string;
  publicProfileEnabled?: boolean;
  learningGoals: string[];
  interests: string[];
  settings: ProfileSettings;
  batches: ProfileBatchAssociation[];
}

export interface PublicTeacherProfile {
  promotionTracking?: import('./promotions.js').PromotionTracking;
  hasPromotionBadge?: boolean;
  introVideoUploaded?: boolean;
  introVideoDurationSeconds?: number;
  introVideoUrl?: string;

  teachingAreas?: import('./teaching-catalog.js').TeacherTeachingArea[];
  teacherSubjectIds?: string[];
  curriculumIds?: string[];
  teachingCountries?: string[];
  learnerAgeGroups?: string[];
  teachingLevels?: string[];

  id: string;
  displayName: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string;
  coverImageUrl?: string;
  location?: string;
  timezone?: string;
  languages: string[];
  skills: string[];
  credentials: ProfileCredential[];
  education: ProfileCredential[];
  experience: ProfileExperience[];
  socialLinks: ProfileSocialLink[];
  availability?: string;
  gallery: TeacherPublicContentItem[];
  demoClasses: TeacherPublicContentItem[];
  batches: ProfileBatchAssociation[];
}

export interface UpdateMyProfileRequest {
  introVideoUrl?: string;
  assessmentResponses?: import('./teaching-catalog.js').TutorAssessmentResponse[];

  teachingAreas?: import('./teaching-catalog.js').TeacherTeachingArea[];
  teacherSubjectIds?: string[];
  curriculumIds?: string[];
  teachingCountries?: string[];
  learnerAgeGroups?: string[];
  teachingLevels?: string[];

  displayName?: string;
  phone?: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string;
  coverImageUrl?: string;
  location?: string;
  timezone?: string;
  languages?: string[];
  skills?: string[];
  credentials?: ProfileCredential[];
  education?: ProfileCredential[];
  experience?: ProfileExperience[];
  socialLinks?: ProfileSocialLink[];
  availability?: string;
  publicProfileEnabled?: boolean;
  learningGoals?: string[];
  interests?: string[];
}

export interface UpdateMySettingsRequest {
  theme?: ProfileThemePreference;
  locale?: string;
  notifications?: Partial<ProfileNotificationSettings>;
  privacy?: Partial<ProfilePrivacySettings>;
  liveClassDefaults?: Partial<LiveClassSettings>;
}

export interface ProfileMediaUploadResponse {
  field: 'avatarUrl' | 'coverImageUrl';
  url: string;
}
