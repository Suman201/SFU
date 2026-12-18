import { Releases as ReleaseState } from '../../../core/services/releases';
import { DateTimePicker } from '../../../shared/date-time-picker/date-time-picker';
import { SearchSelect } from '../../../shared/search-select/search-select';
import { formatOptions, formatExample, timeZoneOptions, timeZoneLabel } from '../../../shared/preferences/preference-options';
import { formatMoneyWithCode, isCurrencyCode } from '@native-sfu/contracts';
import { TutorVerification } from '../../../shared/tutor-verification/tutor-verification';
import { TeachingAreasEditor } from '../../../shared/teaching-areas/teaching-areas-editor';
import { DestroyRef } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  EUROPEAN_MARKETS,
  PROMOTION_CURRENCY,
  PROMOTION_FEES_CENTS,
  promotionPaymentLabel,
  promotionStatusLabel,
  TEACHING_LEVELS,
  legacyTeachingAreas,
  type TeacherTeachingArea,
  teachingCategoryPath,
  resolveTeachingAssessments,
  type CategoryAssessment,
  type TeachingCatalogSnapshot,
  type TutorApplication,
} from '@native-sfu/contracts';
import { FormsModule } from '@angular/forms';
import { finalize, Subscription } from 'rxjs';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  AnalyticsVisibility,
  LiveClassSettings,
  LiveClassSettingsPatch,
  ProfileBatchAssociation,
  ProfileCredential,
  ProfileExperience,
  ProfileSettings,
  ProfileSocialLink,
  ProfileThemePreference,
  ProfileUser,
  RecordingVisibility,
  ScreenShareQualityLimit,
  StudentVideoQualityLimit,
  TeacherPromotion,
  TeacherPromotionPlacement,
  TeacherPublicContentItem,
  TeacherPublicContentItemType,
  TeacherPublicContentMediaType,
  UpdateMyProfileRequest,
  UpdateTeacherPublicContentRequest,
  UpdateMySettingsRequest,
} from '@native-sfu/contracts';
import { ProfileService } from '../../../core/services/profile.service';
import { ThemeService } from '../../../core/services/theme.service';
import { Footer } from '../../../shared/footer/footer';
import { CurrencyService } from '../../../core/services/currency.service';
import { Header } from '../../../shared/header/header';

type TeacherProfileTab = 'credentials' | 'experience' | 'links' | 'batches';

interface ProfileMetric {
  label: string;
  value: string;
}

interface ProfileTab {
  id: TeacherProfileTab;
  label: string;
}

interface TeacherProfileForm {
  introVideoUrl: string;
  assessmentResponses: import('@native-sfu/contracts').TutorAssessmentResponse[];
  displayName: string;
  phone: string;
  headline: string;
  bio: string;
  location: string;
  timezone: string;
  availability: string;
  languagesText: string;
  skillsText: string;
  credentials: ProfileCredential[];
  education: ProfileCredential[];
  experience: ProfileExperience[];
  socialLinks: ProfileSocialLink[];
  teachingAreas: TeacherTeachingArea[];
  teacherSubjectIds: string[];
  curriculumIds: string[];
  teachingCountries: string[];
  learnerAgeGroups: string[];
  teachingLevels: string[];
  publicProfileEnabled: boolean;
}

interface ProfileSettingsForm {
  theme: ProfileThemePreference;
  locale: string;
  notificationEmail: boolean;
  notificationClassReminders: boolean;
  notificationChatMessages: boolean;
  notificationAnnouncements: boolean;
  notificationRecordingReady: boolean;
  privacyShowEmail: boolean;
  privacyAllowTeacherMessages: boolean;
}

interface LiveSettingsForm {
  studentsJoinMuted: boolean;
  studentsJoinCameraOff: boolean;
  requirePrejoinDeviceCheck: boolean;
  allowStudentsToUnmuteSelf: boolean;
  allowStudentsToStartCameraSelf: boolean;
  privateTeacherStudentChatEnabled: boolean;
  teacherBroadcastEnabled: boolean;
  chatAttachmentsEnabled: boolean;
  messageLengthLimit: number;
  whiteboardSharingEnabled: boolean;
  studentWhiteboardControlEnabled: boolean;
  maxActiveWhiteboardControllers: number;
  handRaiseEnabled: boolean;
  maxActiveSpeakers: number;
  recordingEnabled: boolean;
  autoRecordOnStart: boolean;
  teacherManualRecordingControlEnabled: boolean;
  recordingVisibility: RecordingVisibility;
  presentThresholdMinutes: number;
  presentThresholdPercentage: number;
  lateJoinThresholdMinutes: number;
  teacherAttendanceExportEnabled: boolean;
  waitingRoomEnabled: boolean;
  lockClassAfterTeacherStarts: boolean;
  allowEnrolledStudentReconnectAfterLock: boolean;
  teacherReconnectGraceMessagingEnabled: boolean;
  materialsEnabled: boolean;
  teacherCanUploadMaterials: boolean;
  studentsCanDownloadMaterials: boolean;
  publishMaterialsBeforeClass: boolean;
  publishMaterialsAfterClass: boolean;
  allowedMaterialTypesText: string;
  maxMaterialFileSizeMb: number;
  classReminderEnabled: boolean;
  classReminderMinutesBefore: number;
  notifyWhenTeacherStarts: boolean;
  notifyRecordingAvailable: boolean;
  notifyNewMaterialUploaded: boolean;
  notifyMissedClass: boolean;
  questionQueueEnabled: boolean;
  allowAnonymousQuestions: boolean;
  allowStudentUpvotes: boolean;
  teacherCanMarkAnswered: boolean;
  maxOpenQuestionsPerStudent: number;
  recordingRetentionDays: number;
  allowTeacherPublishRecording: boolean;
  allowStudentsDownloadRecording: boolean;
  autoArchiveExpiredRecordings: boolean;
  studentScreenShareEnabled: boolean;
  studentScreenShareRequiresApproval: boolean;
  maxActiveStudentShares: number;
  analyticsEnabled: boolean;
  trackEngagementEvents: boolean;
  trackMediaQuality: boolean;
  trackChatParticipation: boolean;
  trackWhiteboardParticipation: boolean;
  trackQuestionParticipation: boolean;
  analyticsVisibility: AnalyticsVisibility;
  inactiveDetectionEnabled: boolean;
  inactiveAfterMinutes: number;
  countBackgroundTabAsInactive: boolean;
  countMutedNoCameraAsInactive: boolean;
  notifyTeacherOnInactiveStudents: boolean;
  includeInactiveTimeInAttendance: boolean;
  adaptiveQualityEnabled: boolean;
  lowBandwidthModeEnabled: boolean;
  maxStudentVideoQuality: StudentVideoQualityLimit;
  maxScreenShareQuality: ScreenShareQualityLimit;
  disableStudentVideoOnPoorNetwork: boolean;
  preferAudioOnPoorNetwork: boolean;
  showNetworkWarnings: boolean;
  exportControlsEnabled: boolean;
  allowAttendanceExport: boolean;
  allowChatExport: boolean;
  allowQuestionExport: boolean;
  allowRecordingDownload: boolean;
  includePrivateChatInExports: boolean;
  anonymizeStudentExports: boolean;
  exportRetentionDays: number;
  requireExportAuditLog: boolean;
}

interface PublicContentForm {
  itemType: TeacherPublicContentItemType;
  title: string;
  description: string;
  mediaType: TeacherPublicContentMediaType;
  externalUrl: string;
  tagsText: string;
  topicsText: string;
  sortOrder: number;
}

interface PromotionForm {
  placement: TeacherPromotionPlacement;
  startsAt: string;
  endsAt: string;
  reason: string;
  paymentReference: string;
}

const PROFILE_TABS: ProfileTab[] = [
  { id: 'credentials', label: 'Credentials' },
  { id: 'experience', label: 'Experience' },
  { id: 'links', label: 'Links' },
  { id: 'batches', label: 'Batches' },
];

const EMPTY_FORM: TeacherProfileForm = {
  introVideoUrl: '',
  assessmentResponses: [],
  displayName: '',
  phone: '',
  headline: '',
  bio: '',
  location: '',
  timezone: '',
  availability: '',
  languagesText: '',
  skillsText: '',
  credentials: [],
  education: [],
  experience: [],
  socialLinks: [],
  teachingAreas: [],
  teacherSubjectIds: [],
  curriculumIds: [],
  teachingCountries: [],
  learnerAgeGroups: [],
  teachingLevels: [],
  publicProfileEnabled: false,
};

const EMPTY_SETTINGS_FORM: ProfileSettingsForm = {
  theme: 'system',
  locale: 'en-US',
  notificationEmail: true,
  notificationClassReminders: true,
  notificationChatMessages: true,
  notificationAnnouncements: true,
  notificationRecordingReady: true,
  privacyShowEmail: false,
  privacyAllowTeacherMessages: true,
};

const EMPTY_LIVE_SETTINGS_FORM: LiveSettingsForm = {
  studentsJoinMuted: true,
  studentsJoinCameraOff: true,
  requirePrejoinDeviceCheck: true,
  allowStudentsToUnmuteSelf: true,
  allowStudentsToStartCameraSelf: true,
  privateTeacherStudentChatEnabled: true,
  teacherBroadcastEnabled: true,
  chatAttachmentsEnabled: true,
  messageLengthLimit: 2000,
  whiteboardSharingEnabled: true,
  studentWhiteboardControlEnabled: true,
  maxActiveWhiteboardControllers: 1,
  handRaiseEnabled: true,
  maxActiveSpeakers: 3,
  recordingEnabled: true,
  autoRecordOnStart: false,
  teacherManualRecordingControlEnabled: true,
  recordingVisibility: 'enrolled_students',
  presentThresholdMinutes: 10,
  presentThresholdPercentage: 50,
  lateJoinThresholdMinutes: 10,
  teacherAttendanceExportEnabled: true,
  waitingRoomEnabled: false,
  lockClassAfterTeacherStarts: false,
  allowEnrolledStudentReconnectAfterLock: true,
  teacherReconnectGraceMessagingEnabled: true,
  materialsEnabled: true,
  teacherCanUploadMaterials: true,
  studentsCanDownloadMaterials: true,
  publishMaterialsBeforeClass: false,
  publishMaterialsAfterClass: true,
  allowedMaterialTypesText: 'pdf, image, document, slides, link, file',
  maxMaterialFileSizeMb: 10,
  classReminderEnabled: true,
  classReminderMinutesBefore: 30,
  notifyWhenTeacherStarts: true,
  notifyRecordingAvailable: true,
  notifyNewMaterialUploaded: true,
  notifyMissedClass: false,
  questionQueueEnabled: true,
  allowAnonymousQuestions: false,
  allowStudentUpvotes: true,
  teacherCanMarkAnswered: true,
  maxOpenQuestionsPerStudent: 3,
  recordingRetentionDays: 30,
  allowTeacherPublishRecording: false,
  allowStudentsDownloadRecording: true,
  autoArchiveExpiredRecordings: true,
  studentScreenShareEnabled: true,
  studentScreenShareRequiresApproval: true,
  maxActiveStudentShares: 1,
  analyticsEnabled: true,
  trackEngagementEvents: true,
  trackMediaQuality: true,
  trackChatParticipation: true,
  trackWhiteboardParticipation: true,
  trackQuestionParticipation: true,
  analyticsVisibility: 'admin_and_teacher',
  inactiveDetectionEnabled: false,
  inactiveAfterMinutes: 10,
  countBackgroundTabAsInactive: true,
  countMutedNoCameraAsInactive: false,
  notifyTeacherOnInactiveStudents: true,
  includeInactiveTimeInAttendance: false,
  adaptiveQualityEnabled: true,
  lowBandwidthModeEnabled: false,
  maxStudentVideoQuality: 'auto',
  maxScreenShareQuality: 'auto',
  disableStudentVideoOnPoorNetwork: false,
  preferAudioOnPoorNetwork: true,
  showNetworkWarnings: true,
  exportControlsEnabled: true,
  allowAttendanceExport: true,
  allowChatExport: false,
  allowQuestionExport: false,
  allowRecordingDownload: true,
  includePrivateChatInExports: false,
  anonymizeStudentExports: false,
  exportRetentionDays: 365,
  requireExportAuditLog: true,
};

const EMPTY_PUBLIC_CONTENT_FORM: PublicContentForm = {
  itemType: 'gallery',
  title: '',
  description: '',
  mediaType: 'image',
  externalUrl: '',
  tagsText: '',
  topicsText: '',
  sortOrder: 0,
};

const PROMOTION_PLANS = {
  marketplace_featured: {
    label: 'Marketplace featured',
    description: 'Appear in Featured teachers when learners browse the marketplace.',
  },
  search_boost: {
    label: 'Search boost',
    description: 'Appear near the top of matching teacher search results.',
  },
  profile_badge: {
    label: 'Profile badge',
    description: 'Display a promoted badge beside your name on your public profile.',
  },
} satisfies Record<TeacherPromotionPlacement, { label: string; description: string }>;

const EMPTY_PROMOTION_FORM: PromotionForm = {
  placement: 'marketplace_featured',
  startsAt: dateTimeInputValue(new Date()),
  endsAt: dateTimeInputValue(addDays(new Date(), 14)),
  reason: '',
  paymentReference: '',
};

@Component({
  selector: 'sfu-teacher-profile',
  standalone: true,
  imports: [DateTimePicker,
    SearchSelect,
    DatePipe,
    Footer,
    Header,
    RouterLink,
    FormsModule,
    TeachingAreasEditor,
    TutorVerification,
  ],
  templateUrl: './teacher-profile.html',
  styleUrls: ['./teacher-profile.scss', './teacher-onboarding.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class TeacherProfile implements OnInit {
  protected readonly releases = inject(ReleaseState);
  protected readonly formatOptions = formatOptions;
  protected readonly formatExample = formatExample;
  protected readonly timeZoneOptions = timeZoneOptions;
  protected readonly timeZoneLabel = timeZoneLabel;
  private readonly profiles = inject(ProfileService);
  private readonly theme = inject(ThemeService);

  private readonly destroyRef = inject(DestroyRef);
  private historyRequest?: Subscription;
  private historyTimer?: number;
  protected readonly historyError = signal('');
  protected readonly videoBusy = signal(false);
  protected readonly videoPreview = signal('');
  private clearVideoPreview() {
    if (this.videoPreview()) URL.revokeObjectURL(this.videoPreview());
    this.videoPreview.set('');
  }
  protected previewVideo() {
    if (this.videoBusy()) return;
    this.videoBusy.set(true);
    this.profiles
      .previewIntroVideo()
      .pipe(finalize(() => this.videoBusy.set(false)))
      .subscribe({
        next: (blob) => {
          this.clearVideoPreview();
          this.videoPreview.set(URL.createObjectURL(blob));
        },
        error: (e) => this.applicationError.set(this.profiles.errorMessage(e)),
      });
  }
  protected uploadIntroVideo(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.videoBusy()) return;
    if (
      file.size > 50 * 1024 * 1024 ||
      !['video/mp4', 'video/webm'].includes(file.type)
    ) {
      this.applicationError.set('Choose an MP4 or WebM video up to 50 MB.');
      return;
    }
    this.videoBusy.set(true);
    this.applicationError.set('');
    this.profiles
      .uploadIntroVideo(file)
      .pipe(finalize(() => this.videoBusy.set(false)))
      .subscribe({
        next: (result) => {
          this.clearVideoPreview();
          this.form.update((f) => ({ ...f, introVideoUrl: '' }));
          this.profile.update((p) =>
            p
              ? {
                  ...p,
                  ...result,
                  introVideoUrl: '',
                  publicProfileEnabled: false,
                }
              : p,
          );
          this.loadApplication();
          this.notice.set(
            'Introduction video uploaded. Save other profile changes before submitting.',
          );
        },
        error: (e) => this.applicationError.set(this.profiles.errorMessage(e)),
      });
  }
  protected removeVideo() {
    if (this.videoBusy()) return;
    this.videoBusy.set(true);
    this.profiles
      .removeIntroVideo()
      .pipe(finalize(() => this.videoBusy.set(false)))
      .subscribe({
        next: () => {
          this.clearVideoPreview();
          this.form.update((f) => ({ ...f, introVideoUrl: '' }));
          this.profile.update((p) =>
            p
              ? {
                  ...p,
                  introVideoUploaded: false,
                  introVideoUrl: '',
                  publicProfileEnabled: false,
                }
              : p,
          );
          this.loadApplication();
        },
        error: (e) => this.applicationError.set(this.profiles.errorMessage(e)),
      });
  }
  protected readonly section = signal('profile');
  protected readonly sections = [
    { id: 'profile', label: 'Teaching profile' },
    { id: 'media', label: 'Public media' },
    { id: 'promotions', label: 'Promotions' },
  ];
  protected readonly catalog = signal<TeachingCatalogSnapshot>({
    categories: [],
    subjects: [],
    curricula: [],
  });
  protected readonly catalogError = signal('');
  protected readonly application = signal<TutorApplication | null>(null);
  protected readonly applicationError = signal('');
  protected readonly submitting = signal(false);
  protected readonly markets = [...EUROPEAN_MARKETS].sort((a, b) =>
    this.countryName(a).localeCompare(this.countryName(b)),
  );
  protected readonly levels = TEACHING_LEVELS;
  protected readonly editorStep = signal('about');
  protected readonly videoMethod = signal<'upload' | 'link'>('upload');
  protected readonly editorSteps = [
    { id: 'about', label: 'About you' },
    { id: 'subjects', label: 'Subjects & learners' },
    { id: 'video', label: 'Introduction video' },
    { id: 'experience', label: 'Experience' },
    { id: 'assessment', label: 'Teaching assessment' },
    { id: 'review', label: 'Review & submit' },
  ];
  protected readonly editorStepOptions = this.editorSteps.map(step => ({ id: step.id, label: step.label }));
  protected selectEditorStep(id: string): void {
    if (this.editorSteps.some(step => step.id === id)) this.editorStep.set(id);
  }
  protected curriculumSearch = '';
  protected selectedCurriculumName(id: string) {
    return (
      this.catalog().curricula.find((c) => c.id === id)?.name ||
      'Archived curriculum'
    );
  }
  protected filteredCurricula() {
    const q = this.curriculumSearch.trim().toLowerCase();
    return this.catalog().curricula.filter(
      (c) => !q || c.name.toLowerCase().includes(q),
    );
  }
  protected readonly onlyOtherAreas = computed(
    () =>
      this.form().teachingAreas.length > 0 &&
      this.form().teachingAreas.every((a) => !a.categoryId),
  );
  protected readonly requiredAssessments = computed(() =>
    resolveTeachingAssessments(this.catalog(), this.form().teachingAreas),
  );
  protected verificationChanged() {
    this.loadApplication();
    this.form.update((f) => ({ ...f, publicProfileEnabled: false }));
    this.profile.update((p) => (p ? { ...p, publicProfileEnabled: false } : p));
  }
  protected updateTeachingAreas(areas: TeacherTeachingArea[]) {
    this.form.update((f) => ({
      ...f,
      teachingAreas: areas,
      teacherSubjectIds: [...new Set(areas.flatMap((a) => a.subjectIds))],
    }));
  }
  protected categoryLabel(id: string) {
    return teachingCategoryPath(this.catalog().categories, id)
      .map((c) => c.name)
      .join(' › ');
  }
  private responseFor(task: CategoryAssessment) {
    return this.form().assessmentResponses.find(
      (x) => x.categoryId === task.categoryId && x.levelId === task.levelId,
    );
  }
  protected assessmentAnswer(task: CategoryAssessment) {
    return this.responseFor(task)?.response ?? '';
  }
  protected assessmentEvidence(task: CategoryAssessment) {
    return this.responseFor(task)?.evidenceUrl ?? '';
  }
  protected assessmentIsStale(task: CategoryAssessment) {
    const response = this.responseFor(task);
    return response && response.taskVersion !== task.taskVersion;
  }
  protected updateAssessment(
    task: CategoryAssessment,
    field: 'response' | 'evidenceUrl',
    value: string,
  ) {
    this.form.update((f) => {
      const rows = [...f.assessmentResponses];
      const index = rows.findIndex(
        (x) => x.categoryId === task.categoryId && x.levelId === task.levelId,
      );
      const row = {
        ...(rows[index] ?? { response: '' }),
        categoryId: task.categoryId,
        levelId: task.levelId,
        taskVersion: task.taskVersion,
        [field]: value,
      };
      if (index >= 0) rows[index] = row;
      else rows.push(row);
      return { ...f, assessmentResponses: rows };
    });
  }
  protected adultTutorConfirmed = false;
  protected codeOfConductAccepted = false;
  protected safeguardingAccepted = false;
  protected countryName(code: string): string {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  }
  protected toggleSelection(
    field:
      | 'curriculumIds'
      | 'teachingCountries'
      | 'learnerAgeGroups'
      | 'teachingLevels',
    value: string,
  ) {
    const current = this.form()[field];
    const limit = field === 'curriculumIds' ? 12 : 60;
    if (!current.includes(value) && current.length >= limit) {
      this.error.set(`Choose no more than ${limit} entries.`);
      return;
    }
    this.form.update((f) => ({
      ...f,
      [field]: current.includes(value)
        ? current.filter((x) => x !== value)
        : [...current, value],
    }));
  }
  protected loadCatalogue() {
    this.catalogError.set('');
    this.profiles.teachingCatalog().subscribe({
      next: (c) => {
        this.catalog.set(c);
        const profile = this.profile();
        if (
          profile &&
          profile.teachingAreas === undefined &&
          !this.form().teachingAreas.length
        )
          this.updateTeachingAreas(legacyTeachingAreas(profile, c));
      },
      error: () =>
        this.catalogError.set(
          'The teaching catalogue could not load. Retry before choosing subjects.',
        ),
    });
  }
  protected loadApplication() {
    this.applicationError.set('');
    this.profiles.tutorApplication().subscribe({
      next: (a) => this.application.set(a),
      error: (e) => this.applicationError.set(this.profiles.errorMessage(e)),
    });
  }
  protected submitApplication() {
    const a = this.application();
    if (!a || this.submitting()) return;
    this.submitting.set(true);
    this.applicationError.set('');
    this.profiles
      .submitTutorApplication({
        revision: a.revision,
        adultTutorConfirmed: this.adultTutorConfirmed,
        codeOfConductAccepted: this.codeOfConductAccepted,
        safeguardingAccepted: this.safeguardingAccepted,
      })
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (a) => {
          this.application.set(a);
          this.notice.set(
            'Your profile was submitted for review. You can return here to see feedback.',
          );
        },
        error: (e) => this.applicationError.set(this.profiles.errorMessage(e)),
      });
  }
  protected addCredential(key: 'credentials' | 'education') {
    if (this.form()[key].length >= (key === 'credentials' ? 12 : 8)) return;
    this.form.update((f) => ({
      ...f,
      [key]: [...f[key], { title: '', issuer: '', year: '' }],
    }));
  }
  protected updateCredential(
    key: 'credentials' | 'education',
    index: number,
    field: keyof ProfileCredential,
    value: string,
  ) {
    this.form.update((f) => ({
      ...f,
      [key]: f[key].map((item, i) =>
        i === index ? { ...item, [field]: value } : item,
      ),
    }));
  }
  protected removeEntry(
    key: 'credentials' | 'education' | 'experience' | 'socialLinks',
    index: number,
  ) {
    this.form.update((f) => ({
      ...f,
      [key]: f[key].filter((_, i) => i !== index),
    }));
  }
  protected addExperience() {
    if (this.form().experience.length >= 8) return;
    this.form.update((f) => ({
      ...f,
      experience: [
        ...f.experience,
        { role: '', organization: '', period: '', summary: '' },
      ],
    }));
  }
  protected updateExperience(
    index: number,
    field: keyof ProfileExperience,
    value: string,
  ) {
    this.form.update((f) => ({
      ...f,
      experience: f.experience.map((item, i) =>
        i === index ? { ...item, [field]: value } : item,
      ),
    }));
  }
  protected addLink() {
    if (this.form().socialLinks.length >= 8) return;
    this.form.update((f) => ({
      ...f,
      socialLinks: [...f.socialLinks, { label: '', url: '' }],
    }));
  }
  protected updateLink(
    index: number,
    field: keyof ProfileSocialLink,
    value: string,
  ) {
    this.form.update((f) => ({
      ...f,
      socialLinks: f.socialLinks.map((item, i) =>
        i === index ? { ...item, [field]: value } : item,
      ),
    }));
  }
  protected readonly tabs = PROFILE_TABS;
  protected readonly activeTab = signal<TeacherProfileTab>('batches');
  protected readonly profile = signal<ProfileUser | null>(null);
  protected readonly form = signal<TeacherProfileForm>({ ...EMPTY_FORM });
  protected readonly settingsForm = signal<ProfileSettingsForm>({
    ...EMPTY_SETTINGS_FORM,
  });
  protected readonly liveSettingsForm = signal<LiveSettingsForm>({
    ...EMPTY_LIVE_SETTINGS_FORM,
  });
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly savingSettings = signal(false);
  protected readonly savingLiveSettings = signal(false);
  protected readonly savingPublicContent = signal(false);
  protected readonly loadingPromotions = signal(false);
  protected readonly requestingPromotion = signal(false);
  protected readonly uploadingField = signal<'avatar' | 'cover' | null>(null);
  protected readonly uploadingPublicContentId = signal<string | null>(null);
  protected readonly publicContentBusyId = signal<string | null>(null);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly editing = signal(true);
  protected readonly publicContent = signal<TeacherPublicContentItem[]>([]);
  protected readonly publicContentForm = signal<PublicContentForm>({
    ...EMPTY_PUBLIC_CONTENT_FORM,
  });
  protected readonly editingPublicContentId = signal<string | null>(null);
  protected readonly promotions = signal<TeacherPromotion[]>([]);
  protected readonly promotionPlans = PROMOTION_PLANS;
  protected readonly promotionFees = PROMOTION_FEES_CENTS;
  protected readonly promotionCurrency = PROMOTION_CURRENCY;
  protected readonly paymentLabel = promotionPaymentLabel;
  protected readonly placementChoices = Object.keys(PROMOTION_PLANS) as TeacherPromotionPlacement[];
  protected readonly promotionForm = signal<PromotionForm>({
    ...EMPTY_PROMOTION_FORM,
  });

  protected readonly batches = computed(() => this.profile()?.batches ?? []);
  protected readonly galleryContent = computed(() =>
    this.publicContent().filter((item) => item.itemType === 'gallery'),
  );
  protected readonly demoContent = computed(() =>
    this.publicContent().filter((item) => item.itemType === 'demo_class'),
  );
  protected readonly totalStudents = computed(() =>
    this.batches().reduce(
      (total, batch) => total + (batch.enrolledCount ?? 0),
      0,
    ),
  );
  protected readonly metrics = computed<ProfileMetric[]>(() => {
    const profile = this.profile();
    return [
      { label: 'Batches', value: `${this.batches().length}` },
      { label: 'Active students', value: `${this.totalStudents()}` },
      { label: 'Skills', value: `${profile?.skills.length ?? 0}` },
      {
        label: 'Public assets',
        value: `${this.publicContent().filter((item) => item.publishStatus === 'published').length}`,
      },
    ];
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.clearVideoPreview();
      this.stopPromotionHistory();
    });
    this.loadProfile();
    this.loadCatalogue();
    this.loadApplication();
    this.loadLiveSettings();
    this.loadPublicContent();
  }

  protected loadProfile(): void {
    this.loading.set(true);
    this.error.set('');
    this.profiles.getMyProfile().subscribe({
      next: (profile) => {
        this.profile.set(profile);
        this.form.set(this.formFromProfile(profile));
        this.videoMethod.set(profile.introVideoUrl ? 'link' : 'upload');
        this.settingsForm.set(this.settingsFormFromProfile(profile.settings));
        this.theme.setPreference(profile.settings.theme);
      },
      error: (error) => {
        this.error.set(this.profiles.errorMessage(error));
        this.loading.set(false);
      },
      complete: () => this.loading.set(false),
    });
  }

  protected saveProfile(): void {
    if (this.saving()) {
      return;
    }
    if (
      !this.form().displayName.trim() ||
      this.form().credentials.some((x) => !x.title.trim()) ||
      this.form().education.some((x) => !x.title.trim()) ||
      this.form().experience.some((x) => !x.role.trim()) ||
      this.form().socialLinks.some(
        (x) => !x.label.trim() || !/^https?:\/\//i.test(x.url),
      )
    ) {
      this.error.set(
        'Complete the name, qualification titles, experience roles and valid links, or remove empty rows.',
      );
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.profiles.updateMyProfile(this.updateRequest()).subscribe({
      next: (profile) => {
        this.profile.set(profile);
        this.form.set(this.formFromProfile(profile));
        this.loadApplication();
        this.notice.set('Profile updated.');
      },
      error: (error) => {
        this.error.set(this.profiles.errorMessage(error));
        this.saving.set(false);
      },
      complete: () => this.saving.set(false),
    });
  }

  protected saveSettings(): void {
    if (this.savingSettings()) {
      return;
    }
    this.savingSettings.set(true);
    this.error.set('');
    this.notice.set('');
    this.profiles.updateMySettings(this.settingsRequest()).subscribe({
      next: (settings) => {
        this.profile.update((profile) =>
          profile ? { ...profile, settings } : profile,
        );
        this.settingsForm.set(this.settingsFormFromProfile(settings));
        this.theme.setPreference(settings.theme);
        this.notice.set('Settings updated.');
      },
      error: (error) => {
        this.error.set(this.profiles.errorMessage(error));
        this.savingSettings.set(false);
      },
      complete: () => this.savingSettings.set(false),
    });
  }

  protected saveLiveSettings(): void {
    if (this.savingLiveSettings()) {
      return;
    }
    this.savingLiveSettings.set(true);
    this.error.set('');
    this.notice.set('');
    this.profiles
      .updateTeacherLiveSettings(this.liveSettingsRequest())
      .subscribe({
        next: (response) => {
          this.liveSettingsForm.set(
            this.liveSettingsFormFromSettings(response.settings),
          );
          this.notice.set('Live class defaults updated.');
        },
        error: (error) => {
          this.error.set(this.profiles.errorMessage(error));
          this.savingLiveSettings.set(false);
        },
        complete: () => this.savingLiveSettings.set(false),
      });
  }

  protected loadPublicContent(): void {
    this.profiles.listMyPublicContent().subscribe({
      next: (response) => this.publicContent.set(response.items),
      error: (error) => this.error.set(this.profiles.errorMessage(error)),
    });
  }

  protected selectSection(section: string): void {
    this.section.set(section);
    if (section === 'promotions') this.loadPromotions();
    else this.stopPromotionHistory();
  }

  private stopPromotionHistory(): void {
    window.clearTimeout(this.historyTimer);
    this.historyRequest?.unsubscribe();
  }

  private loadPromotions(background = false): void {
    this.stopPromotionHistory();
    this.loadingPromotions.set(!background);
    this.historyRequest = this.profiles.listMyPromotions().pipe(
      finalize(() => this.loadingPromotions.set(false)),
    ).subscribe({
      next: response => {
        this.historyError.set('');
        this.promotions.set(response.items);
        this.scheduleHistoryRefresh(response.refreshAfterMs);
      },
      error: error => {
        this.historyError.set(this.profiles.errorMessage(error));
        this.scheduleHistoryRefresh();
      },
    });
  }

  private scheduleHistoryRefresh(delay = 60_000): void {
    // Also pick up approvals made by an admin while the teacher is viewing history.
    this.historyTimer = window.setTimeout(() => this.loadPromotions(true), Math.min(delay, 60_000));
  }

  protected requestPromotion(): void {
    if (this.requestingPromotion()) {
      return;
    }
    const request = this.promotionRequest();
    if (!request) {
      return;
    }
    this.requestingPromotion.set(true);
    this.error.set('');
    this.notice.set('');
    this.profiles.requestMyPromotion(request).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (promotion) => {
        this.promotions.update((items) => [
          promotion,
          ...items.filter((item) => item.promotionId !== promotion.promotionId),
        ]);
        this.promotionForm.set({
          ...EMPTY_PROMOTION_FORM,
          placement: this.promotionForm().placement,
        });
        this.notice.set('Request submitted. Your fee is saved. Arrange payment with the admin team and quote your campaign ID.');
        if (this.section() === 'promotions') this.loadPromotions(true);
      },
      error: (error) => {
        this.error.set(this.profiles.errorMessage(error));
        this.requestingPromotion.set(false);
      },
      complete: () => this.requestingPromotion.set(false),
    });
  }

  protected savePublicContent(): void {
    if (this.savingPublicContent()) {
      return;
    }
    this.savingPublicContent.set(true);
    this.error.set('');
    this.notice.set('');
    const contentId = this.editingPublicContentId();
    const request = this.publicContentRequest();
    const action = contentId
      ? this.profiles.updateMyPublicContent(
          contentId,
          request as UpdateTeacherPublicContentRequest,
        )
      : this.profiles.createMyPublicContent(request);
    action.subscribe({
      next: (item) => {
        this.upsertPublicContent(item);
        this.resetPublicContentForm();
        this.notice.set(
          contentId
            ? 'Public content updated.'
            : 'Public content draft created.',
        );
      },
      error: (error) => {
        this.error.set(this.profiles.errorMessage(error));
        this.savingPublicContent.set(false);
      },
      complete: () => this.savingPublicContent.set(false),
    });
  }

  protected editPublicContent(item: TeacherPublicContentItem): void {
    this.editingPublicContentId.set(item.contentId);
    this.publicContentForm.set({
      itemType: item.itemType,
      title: item.title,
      description: item.description ?? '',
      mediaType: item.mediaType,
      externalUrl: item.externalUrl ?? '',
      tagsText: item.tags.join(', '),
      topicsText: item.topics.join(', '),
      sortOrder: item.sortOrder,
    });
  }

  protected resetPublicContentForm(): void {
    this.editingPublicContentId.set(null);
    this.publicContentForm.set({ ...EMPTY_PUBLIC_CONTENT_FORM });
  }

  protected publishPublicContent(item: TeacherPublicContentItem): void {
    this.runPublicContentAction(
      item.contentId,
      this.profiles.publishMyPublicContent(item.contentId),
      'Public content published.',
    );
  }

  protected unpublishPublicContent(item: TeacherPublicContentItem): void {
    this.runPublicContentAction(
      item.contentId,
      this.profiles.unpublishMyPublicContent(item.contentId),
      'Public content unpublished.',
    );
  }

  protected deletePublicContent(item: TeacherPublicContentItem): void {
    this.publicContentBusyId.set(item.contentId);
    this.error.set('');
    this.notice.set('');
    this.profiles.deleteMyPublicContent(item.contentId).subscribe({
      next: () => {
        this.publicContent.update((items) =>
          items.filter((candidate) => candidate.contentId !== item.contentId),
        );
        if (this.editingPublicContentId() === item.contentId) {
          this.resetPublicContentForm();
        }
        this.notice.set('Public content archived.');
      },
      error: (error) => {
        this.error.set(this.profiles.errorMessage(error));
        this.publicContentBusyId.set(null);
      },
      complete: () => this.publicContentBusyId.set(null),
    });
  }

  protected uploadPublicContentFile(
    event: Event,
    item: TeacherPublicContentItem,
  ): void {
    const input =
      event.target instanceof HTMLInputElement ? event.target : null;
    const file = input?.files?.[0];
    if (!file) {
      return;
    }
    this.uploadingPublicContentId.set(item.contentId);
    this.error.set('');
    this.notice.set('');
    this.profiles.uploadPublicContentMedia(item.contentId, file).subscribe({
      next: (updated) => {
        this.upsertPublicContent(updated);
        this.notice.set('Public content media uploaded.');
      },
      error: (error) => this.error.set(this.profiles.errorMessage(error)),
      complete: () => {
        this.uploadingPublicContentId.set(null);
        if (input) {
          input.value = '';
        }
      },
    });
  }

  protected uploadAvatar(event: Event): void {
    this.uploadMedia(event, 'avatar');
  }

  protected uploadCover(event: Event): void {
    this.uploadMedia(event, 'cover');
  }

  protected selectTab(tab: TeacherProfileTab): void {
    this.activeTab.set(tab);
  }

  protected tabCount(tab: TeacherProfileTab): number {
    const profile = this.profile();
    switch (tab) {
      case 'credentials':
        return (
          (profile?.credentials.length ?? 0) + (profile?.education.length ?? 0)
        );
      case 'experience':
        return profile?.experience.length ?? 0;
      case 'links':
        return profile?.socialLinks.length ?? 0;
      case 'batches':
        return this.batches().length;
    }
  }

  protected updateForm<K extends keyof TeacherProfileForm>(
    key: K,
    value: TeacherProfileForm[K],
  ): void {
    this.form.update((form) => ({ ...form, [key]: value }));
  }

  protected updateSettingsForm<K extends keyof ProfileSettingsForm>(
    key: K,
    value: ProfileSettingsForm[K],
  ): void {
    this.settingsForm.update((form) => ({ ...form, [key]: value }));
  }

  protected updateLiveSettingsForm<K extends keyof LiveSettingsForm>(
    key: K,
    value: LiveSettingsForm[K],
  ): void {
    this.liveSettingsForm.update((form) => ({ ...form, [key]: value }));
  }

  protected updatePublicContentForm<K extends keyof PublicContentForm>(
    key: K,
    value: PublicContentForm[K],
  ): void {
    this.publicContentForm.update((form) => ({ ...form, [key]: value }));
  }

  protected updatePromotionForm<K extends keyof PromotionForm>(
    key: K,
    value: PromotionForm[K],
  ): void {
    this.promotionForm.update((form) => ({ ...form, [key]: value }));
  }

  protected inputValue(event: Event): string {
    return event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement
      ? event.target.value
      : '';
  }

  protected selectValue(event: Event): string {
    return event.target instanceof HTMLSelectElement ? event.target.value : '';
  }

  protected themeValue(event: Event): ProfileThemePreference {
    const value = this.selectValue(event);
    return value === 'light' || value === 'dark' || value === 'system'
      ? value
      : 'system';
  }

  protected checkedValue(event: Event): boolean {
    return event.target instanceof HTMLInputElement
      ? event.target.checked
      : false;
  }

  protected numberValue(event: Event, fallback = 0): number {
    const value =
      event.target instanceof HTMLInputElement
        ? Number(event.target.value)
        : Number.NaN;
    return Number.isFinite(value) ? value : fallback;
  }

  protected recordingVisibilityValue(event: Event): RecordingVisibility {
    const value = this.selectValue(event);
    if (
      value === 'teacher_only' ||
      value === 'enrolled_students' ||
      value === 'hidden_until_published'
    ) {
      return value;
    }
    return 'enrolled_students';
  }

  protected analyticsVisibilityValue(event: Event): AnalyticsVisibility {
    const value = this.selectValue(event);
    return value === 'teacher_only' ||
      value === 'admin_and_teacher' ||
      value === 'admin_only'
      ? value
      : 'admin_and_teacher';
  }

  protected studentVideoQualityValue(event: Event): StudentVideoQualityLimit {
    const value = this.selectValue(event);
    return value === 'auto' ||
      value === 'low' ||
      value === 'medium' ||
      value === 'high'
      ? value
      : 'auto';
  }

  protected screenShareQualityValue(event: Event): ScreenShareQualityLimit {
    const value = this.selectValue(event);
    return value === 'auto' || value === 'medium' || value === 'high'
      ? value
      : 'auto';
  }

  protected publicContentItemTypeValue(
    event: Event,
  ): TeacherPublicContentItemType {
    const value = this.selectValue(event);
    return value === 'demo_class' ? 'demo_class' : 'gallery';
  }

  protected publicContentMediaTypeValue(
    event: Event,
  ): TeacherPublicContentMediaType {
    const value = this.selectValue(event);
    return value === 'video' ||
      value === 'pdf' ||
      value === 'document' ||
      value === 'slides' ||
      value === 'link'
      ? value
      : 'image';
  }

  protected profileImage(): string {
    const profile = this.profile();
    if (profile?.avatarUrl) {
      return this.profiles.resolveMediaUrl(profile.avatarUrl);
    }
    return this.initialsImage(profile?.displayName ?? 'Teacher', 320, 320);
  }

  protected coverImage(): string {
    const profile = this.profile();
    if (profile?.coverImageUrl) {
      return this.profiles.resolveMediaUrl(profile.coverImageUrl);
    }
    const title = profile?.headline || 'Sapiovian teacher profile';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="420" viewBox="0 0 1440 420" role="img" aria-label="${title} cover image"><defs><linearGradient id="bg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#203438"/><stop offset=".55" stop-color="#0B7973"/><stop offset="1" stop-color="#83B7BB"/></linearGradient><pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0v48" fill="none" stroke="#ffffff" stroke-opacity=".12" stroke-width="1"/></pattern></defs><rect width="1440" height="420" fill="url(#bg)"/><rect width="1440" height="420" fill="url(#grid)"/><path d="M0 310 420 120l420 124 600-214v390H0z" fill="#fff" opacity=".14"/><text x="72" y="116" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="800" fill="#fff">${title}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  protected publicProfileLink(): string {
    return `/teachers/${encodeURIComponent(this.profile()?.id ?? '')}`;
  }

  protected batchFillLabel(batch: ProfileBatchAssociation): string {
    return `${batch.enrolledCount ?? 0}/${batch.capacity ?? 0} students`;
  }

  protected readonly money = inject(CurrencyService);
  protected promotionAmount(promotion: TeacherPromotion) { return promotion.feeCents === undefined ? 'Fee not recorded' : formatMoneyWithCode({ amountMinor: promotion.feeCents, currency: isCurrencyCode(promotion.currency) ? promotion.currency : PROMOTION_CURRENCY }, 'en'); }

  protected feeLabel(value: import("@native-sfu/contracts").BatchMoneyFields & { feeAmount?: number | null }): string {
    return this.money.batch(value);
  }

  protected formatDate(value: string | undefined): string {
    if (!value) {
      return 'No start date';
    }
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(new Date(value));
  }

  protected credentialLabel(item: ProfileCredential): string {
    return [item.issuer, item.year].filter(Boolean).join(' - ') || 'Credential';
  }

  protected publicContentUrl(item: TeacherPublicContentItem): string {
    return this.profiles.resolveMediaUrl(
      item.externalUrl || item.publicUrl || item.thumbnailUrl,
    );
  }

  protected publicContentStatusLabel(item: TeacherPublicContentItem): string {
    if (item.publishStatus === 'published') {
      return 'Published';
    }
    return item.publishStatus === 'unpublished' ? 'Unpublished' : 'Draft';
  }

  protected readonly promotionStatusLabel = promotionStatusLabel;

  protected canRequestPromotion(profile: ProfileUser): boolean {
    return Boolean(
      profile.publicProfileEnabled && profile.headline && profile.bio,
    );
  }

  protected isPublicContentBusy(item: TeacherPublicContentItem): boolean {
    return (
      this.publicContentBusyId() === item.contentId ||
      this.uploadingPublicContentId() === item.contentId
    );
  }

  private loadLiveSettings(): void {
    this.profiles.getTeacherLiveSettings().subscribe({
      next: (response) => {
        this.liveSettingsForm.set(
          this.liveSettingsFormFromSettings(response.settings),
        );
      },
      error: (error) => this.error.set(this.profiles.errorMessage(error)),
    });
  }

  private uploadMedia(event: Event, kind: 'avatar' | 'cover'): void {
    const input =
      event.target instanceof HTMLInputElement ? event.target : null;
    const file = input?.files?.[0];
    if (!file) {
      return;
    }
    this.uploadingField.set(kind);
    this.error.set('');
    this.notice.set('');
    const request =
      kind === 'avatar'
        ? this.profiles.uploadProfileAvatar(file)
        : this.profiles.uploadProfileCover(file);
    request
      .pipe(
        finalize(() => {
          this.uploadingField.set(null);
          if (input) input.value = '';
        }),
      )
      .subscribe({
        next: (response) => {
          this.profile.update((profile) =>
            profile ? { ...profile, [response.field]: response.url } : profile,
          );
          this.loadApplication();
          this.form.update((f) => ({ ...f, publicProfileEnabled: false }));
          this.profile.update((p) =>
            p ? { ...p, publicProfileEnabled: false } : p,
          );
          this.notice.set(
            kind === 'avatar' ? 'Avatar updated.' : 'Cover image updated.',
          );
        },
        error: (error) => this.error.set(this.profiles.errorMessage(error)),
        complete: () => {
          this.uploadingField.set(null);
          if (input) {
            input.value = '';
          }
        },
      });
  }

  private runPublicContentAction(
    contentId: string,
    request: ReturnType<ProfileService['publishMyPublicContent']>,
    message: string,
  ): void {
    this.publicContentBusyId.set(contentId);
    this.error.set('');
    this.notice.set('');
    request.subscribe({
      next: (item) => {
        this.upsertPublicContent(item);
        this.notice.set(message);
      },
      error: (error) => {
        this.error.set(this.profiles.errorMessage(error));
        this.publicContentBusyId.set(null);
      },
      complete: () => this.publicContentBusyId.set(null),
    });
  }

  private upsertPublicContent(item: TeacherPublicContentItem): void {
    this.publicContent.update((items) => {
      const next = items.filter(
        (candidate) => candidate.contentId !== item.contentId,
      );
      next.push(item);
      return next.sort(
        (a, b) =>
          a.sortOrder - b.sortOrder || b.createdAt.localeCompare(a.createdAt),
      );
    });
  }

  private publicContentRequest() {
    const form = this.publicContentForm();
    return {
      itemType: form.itemType,
      title: form.title,
      description: form.description,
      mediaType: form.mediaType,
      externalUrl: form.externalUrl,
      tags: this.parseList(form.tagsText),
      topics: this.parseList(form.topicsText),
      sortOrder: form.sortOrder,
    };
  }

  private promotionRequest() {
    const form = this.promotionForm();
    const startsAt = new Date(form.startsAt);
    const endsAt = new Date(form.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      this.error.set('Promotion start and end dates must be valid.');
      return null;
    }
    if (endsAt <= startsAt) {
      this.error.set('Promotion end date must be after the start date.');
      return null;
    }
    return {
      placement: form.placement,
      quotedFeeCents: PROMOTION_FEES_CENTS[form.placement],
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
      ...(form.paymentReference.trim()
        ? { paymentReference: form.paymentReference.trim() }
        : {}),
    };
  }

  private updateRequest(): UpdateMyProfileRequest {
    const form = this.form();
    return {
      introVideoUrl: form.introVideoUrl,
      assessmentResponses: form.assessmentResponses.filter((r) =>
        this.requiredAssessments().some(
          (c) => c.categoryId === r.categoryId && c.levelId === r.levelId,
        ),
      ),
      displayName: form.displayName,
      phone: form.phone,
      headline: form.headline,
      bio: form.bio,
      location: form.location,
      timezone: form.timezone,
      availability: form.availability,

      skills: this.parseList(form.skillsText),
      credentials: form.credentials,
      education: form.education,
      experience: form.experience,
      socialLinks: form.socialLinks,
      teachingAreas: form.teachingAreas.map((a) => ({
        ...a,
        otherSubjects: a.otherSubjects.map((n) => n.trim()).filter(Boolean),
      })),
      curriculumIds: form.curriculumIds,
      teachingCountries: form.teachingCountries,
      learnerAgeGroups: form.learnerAgeGroups,

      publicProfileEnabled:
        this.application()?.status === 'approved' && form.publicProfileEnabled,
    };
  }

  private settingsRequest(): UpdateMySettingsRequest {
    const form = this.settingsForm();
    return {
      theme: form.theme,
      locale: form.locale,
      notifications: {
        email: form.notificationEmail,
        classReminders: form.notificationClassReminders,
        chatMessages: form.notificationChatMessages,
        announcements: form.notificationAnnouncements,
        recordingReady: form.notificationRecordingReady,
      },
      privacy: {
        showEmailOnPublicProfile: form.privacyShowEmail,
        allowTeacherMessages: form.privacyAllowTeacherMessages,
      },
    };
  }

  private liveSettingsRequest(): LiveClassSettingsPatch {
    const form = this.liveSettingsForm();
    return {
      media: {
        studentsJoinMuted: form.studentsJoinMuted,
        studentsJoinCameraOff: form.studentsJoinCameraOff,
        requirePrejoinDeviceCheck: form.requirePrejoinDeviceCheck,
        allowStudentsToUnmuteSelf: form.allowStudentsToUnmuteSelf,
        allowStudentsToStartCameraSelf: form.allowStudentsToStartCameraSelf,
      },
      chat: {
        privateTeacherStudentChatEnabled: form.privateTeacherStudentChatEnabled,
        teacherBroadcastEnabled: form.teacherBroadcastEnabled,
        chatAttachmentsEnabled: form.chatAttachmentsEnabled,
        messageLengthLimit: form.messageLengthLimit,
      },
      whiteboard: {
        whiteboardSharingEnabled: form.whiteboardSharingEnabled,
        studentWhiteboardControlEnabled: form.studentWhiteboardControlEnabled,
        maxActiveWhiteboardControllers: form.maxActiveWhiteboardControllers,
      },
      speaking: {
        handRaiseEnabled: form.handRaiseEnabled,
        maxActiveSpeakers: form.maxActiveSpeakers,
      },
      recording: {
        recordingEnabled: form.recordingEnabled,
        autoRecordOnStart: form.autoRecordOnStart,
        teacherManualRecordingControlEnabled:
          form.teacherManualRecordingControlEnabled,
        visibility: form.recordingVisibility,
      },
      attendance: {
        presentThresholdMinutes: form.presentThresholdMinutes,
        presentThresholdPercentage: form.presentThresholdPercentage,
        lateJoinThresholdMinutes: form.lateJoinThresholdMinutes,
        teacherAttendanceExportEnabled: form.teacherAttendanceExportEnabled,
      },
      access: {
        waitingRoomEnabled: form.waitingRoomEnabled,
        lockClassAfterTeacherStarts: form.lockClassAfterTeacherStarts,
        allowEnrolledStudentReconnectAfterLock:
          form.allowEnrolledStudentReconnectAfterLock,
        teacherReconnectGraceMessagingEnabled:
          form.teacherReconnectGraceMessagingEnabled,
      },
      materials: {
        materialsEnabled: form.materialsEnabled,
        teacherCanUploadMaterials: form.teacherCanUploadMaterials,
        studentsCanDownloadMaterials: form.studentsCanDownloadMaterials,
        publishMaterialsBeforeClass: form.publishMaterialsBeforeClass,
        publishMaterialsAfterClass: form.publishMaterialsAfterClass,
        allowedMaterialTypes: this.materialTypesFromText(
          form.allowedMaterialTypesText,
        ),
        maxMaterialFileSizeMb: form.maxMaterialFileSizeMb,
      },
      notifications: {
        classReminderEnabled: form.classReminderEnabled,
        classReminderMinutesBefore: form.classReminderMinutesBefore,
        notifyWhenTeacherStarts: form.notifyWhenTeacherStarts,
        notifyRecordingAvailable: form.notifyRecordingAvailable,
        notifyNewMaterialUploaded: form.notifyNewMaterialUploaded,
        notifyMissedClass: form.notifyMissedClass,
      },
      questionQueue: {
        questionQueueEnabled: form.questionQueueEnabled,
        allowAnonymousQuestions: form.allowAnonymousQuestions,
        allowStudentUpvotes: form.allowStudentUpvotes,
        teacherCanMarkAnswered: form.teacherCanMarkAnswered,
        maxOpenQuestionsPerStudent: form.maxOpenQuestionsPerStudent,
      },
      recordingRetention: {
        recordingRetentionDays: form.recordingRetentionDays,
        allowTeacherPublishRecording: form.allowTeacherPublishRecording,
        allowStudentsDownloadRecording: form.allowStudentsDownloadRecording,
        autoArchiveExpiredRecordings: form.autoArchiveExpiredRecordings,
      },
      studentScreenShare: {
        studentScreenShareEnabled: form.studentScreenShareEnabled,
        studentScreenShareRequiresApproval: true,
        maxActiveStudentShares: form.maxActiveStudentShares,
      },
      advancedAnalytics: {
        analyticsEnabled: form.analyticsEnabled,
        trackEngagementEvents: form.trackEngagementEvents,
        trackMediaQuality: form.trackMediaQuality,
        trackChatParticipation: form.trackChatParticipation,
        trackWhiteboardParticipation: form.trackWhiteboardParticipation,
        trackQuestionParticipation: form.trackQuestionParticipation,
        analyticsVisibility: form.analyticsVisibility,
      },
      inactiveDetection: {
        inactiveDetectionEnabled: form.inactiveDetectionEnabled,
        inactiveAfterMinutes: form.inactiveAfterMinutes,
        countBackgroundTabAsInactive: form.countBackgroundTabAsInactive,
        countMutedNoCameraAsInactive: form.countMutedNoCameraAsInactive,
        notifyTeacherOnInactiveStudents: form.notifyTeacherOnInactiveStudents,
        includeInactiveTimeInAttendance: form.includeInactiveTimeInAttendance,
      },
      bandwidthPolicy: {
        adaptiveQualityEnabled: form.adaptiveQualityEnabled,
        lowBandwidthModeEnabled: form.lowBandwidthModeEnabled,
        maxStudentVideoQuality: form.maxStudentVideoQuality,
        maxScreenShareQuality: form.maxScreenShareQuality,
        disableStudentVideoOnPoorNetwork: form.disableStudentVideoOnPoorNetwork,
        preferAudioOnPoorNetwork: form.preferAudioOnPoorNetwork,
        showNetworkWarnings: form.showNetworkWarnings,
      },
      exportControls: {
        exportControlsEnabled: form.exportControlsEnabled,
        allowAttendanceExport: form.allowAttendanceExport,
        allowChatExport: form.allowChatExport,
        allowQuestionExport: form.allowQuestionExport,
        allowRecordingDownload: form.allowRecordingDownload,
        includePrivateChatInExports: form.includePrivateChatInExports,
        anonymizeStudentExports: form.anonymizeStudentExports,
        exportRetentionDays: form.exportRetentionDays,
        requireExportAuditLog: form.requireExportAuditLog,
      },
    };
  }

  private formFromProfile(profile: ProfileUser): TeacherProfileForm {
    return {
      introVideoUrl: profile.introVideoUrl ?? '',
      assessmentResponses: (profile.assessmentResponses ?? []).map((x) => ({
        ...x,
      })),
      displayName: profile.displayName,
      phone: profile.phone ?? '',
      headline: profile.headline ?? '',
      bio: profile.bio ?? '',
      location: profile.location ?? '',
      timezone: profile.timezone ?? '',
      availability: profile.availability ?? '',
      languagesText: profile.languages.join(', '),
      skillsText: profile.skills.join(', '),
      credentials: profile.credentials.map((item) => ({ ...item })),
      education: profile.education.map((item) => ({ ...item })),
      experience: profile.experience.map((item) => ({ ...item })),
      socialLinks: profile.socialLinks.map((item) => ({ ...item })),
      teachingAreas: legacyTeachingAreas(profile, this.catalog()),
      teacherSubjectIds: [...(profile.teacherSubjectIds ?? [])],
      curriculumIds: [...(profile.curriculumIds ?? [])],
      teachingCountries: [...(profile.teachingCountries ?? [])],
      learnerAgeGroups: [...(profile.learnerAgeGroups ?? [])],
      teachingLevels: [...(profile.teachingLevels ?? [])],
      publicProfileEnabled: Boolean(profile.publicProfileEnabled),
    };
  }

  private settingsFormFromProfile(
    settings: ProfileSettings,
  ): ProfileSettingsForm {
    return {
      theme: settings.theme,
      locale: settings.locale,
      notificationEmail: settings.notifications.email,
      notificationClassReminders: settings.notifications.classReminders,
      notificationChatMessages: settings.notifications.chatMessages,
      notificationAnnouncements: settings.notifications.announcements,
      notificationRecordingReady: settings.notifications.recordingReady,
      privacyShowEmail: settings.privacy.showEmailOnPublicProfile,
      privacyAllowTeacherMessages: settings.privacy.allowTeacherMessages,
    };
  }

  private liveSettingsFormFromSettings(
    settings: LiveClassSettings,
  ): LiveSettingsForm {
    return {
      studentsJoinMuted: settings.media.studentsJoinMuted,
      studentsJoinCameraOff: settings.media.studentsJoinCameraOff,
      requirePrejoinDeviceCheck: settings.media.requirePrejoinDeviceCheck,
      allowStudentsToUnmuteSelf: settings.media.allowStudentsToUnmuteSelf,
      allowStudentsToStartCameraSelf:
        settings.media.allowStudentsToStartCameraSelf,
      privateTeacherStudentChatEnabled:
        settings.chat.privateTeacherStudentChatEnabled,
      teacherBroadcastEnabled: settings.chat.teacherBroadcastEnabled,
      chatAttachmentsEnabled: settings.chat.chatAttachmentsEnabled,
      messageLengthLimit: settings.chat.messageLengthLimit,
      whiteboardSharingEnabled: settings.whiteboard.whiteboardSharingEnabled,
      studentWhiteboardControlEnabled:
        settings.whiteboard.studentWhiteboardControlEnabled,
      maxActiveWhiteboardControllers:
        settings.whiteboard.maxActiveWhiteboardControllers,
      handRaiseEnabled: settings.speaking.handRaiseEnabled,
      maxActiveSpeakers: settings.speaking.maxActiveSpeakers,
      recordingEnabled: settings.recording.recordingEnabled,
      autoRecordOnStart: settings.recording.autoRecordOnStart,
      teacherManualRecordingControlEnabled:
        settings.recording.teacherManualRecordingControlEnabled,
      recordingVisibility: settings.recording.visibility,
      presentThresholdMinutes: settings.attendance.presentThresholdMinutes,
      presentThresholdPercentage:
        settings.attendance.presentThresholdPercentage,
      lateJoinThresholdMinutes: settings.attendance.lateJoinThresholdMinutes,
      teacherAttendanceExportEnabled:
        settings.attendance.teacherAttendanceExportEnabled,
      waitingRoomEnabled: settings.access.waitingRoomEnabled,
      lockClassAfterTeacherStarts: settings.access.lockClassAfterTeacherStarts,
      allowEnrolledStudentReconnectAfterLock:
        settings.access.allowEnrolledStudentReconnectAfterLock,
      teacherReconnectGraceMessagingEnabled:
        settings.access.teacherReconnectGraceMessagingEnabled,
      materialsEnabled: settings.materials.materialsEnabled,
      teacherCanUploadMaterials: settings.materials.teacherCanUploadMaterials,
      studentsCanDownloadMaterials:
        settings.materials.studentsCanDownloadMaterials,
      publishMaterialsBeforeClass:
        settings.materials.publishMaterialsBeforeClass,
      publishMaterialsAfterClass: settings.materials.publishMaterialsAfterClass,
      allowedMaterialTypesText:
        settings.materials.allowedMaterialTypes.join(', '),
      maxMaterialFileSizeMb: settings.materials.maxMaterialFileSizeMb,
      classReminderEnabled: settings.notifications.classReminderEnabled,
      classReminderMinutesBefore:
        settings.notifications.classReminderMinutesBefore,
      notifyWhenTeacherStarts: settings.notifications.notifyWhenTeacherStarts,
      notifyRecordingAvailable: settings.notifications.notifyRecordingAvailable,
      notifyNewMaterialUploaded:
        settings.notifications.notifyNewMaterialUploaded,
      notifyMissedClass: settings.notifications.notifyMissedClass,
      questionQueueEnabled: settings.questionQueue.questionQueueEnabled,
      allowAnonymousQuestions: settings.questionQueue.allowAnonymousQuestions,
      allowStudentUpvotes: settings.questionQueue.allowStudentUpvotes,
      teacherCanMarkAnswered: settings.questionQueue.teacherCanMarkAnswered,
      maxOpenQuestionsPerStudent:
        settings.questionQueue.maxOpenQuestionsPerStudent,
      recordingRetentionDays:
        settings.recordingRetention.recordingRetentionDays,
      allowTeacherPublishRecording:
        settings.recordingRetention.allowTeacherPublishRecording,
      allowStudentsDownloadRecording:
        settings.recordingRetention.allowStudentsDownloadRecording,
      autoArchiveExpiredRecordings:
        settings.recordingRetention.autoArchiveExpiredRecordings,
      studentScreenShareEnabled:
        settings.studentScreenShare.studentScreenShareEnabled,
      studentScreenShareRequiresApproval: true,
      maxActiveStudentShares:
        settings.studentScreenShare.maxActiveStudentShares,
      analyticsEnabled: settings.advancedAnalytics.analyticsEnabled,
      trackEngagementEvents: settings.advancedAnalytics.trackEngagementEvents,
      trackMediaQuality: settings.advancedAnalytics.trackMediaQuality,
      trackChatParticipation: settings.advancedAnalytics.trackChatParticipation,
      trackWhiteboardParticipation:
        settings.advancedAnalytics.trackWhiteboardParticipation,
      trackQuestionParticipation:
        settings.advancedAnalytics.trackQuestionParticipation,
      analyticsVisibility: settings.advancedAnalytics.analyticsVisibility,
      inactiveDetectionEnabled:
        settings.inactiveDetection.inactiveDetectionEnabled,
      inactiveAfterMinutes: settings.inactiveDetection.inactiveAfterMinutes,
      countBackgroundTabAsInactive:
        settings.inactiveDetection.countBackgroundTabAsInactive,
      countMutedNoCameraAsInactive:
        settings.inactiveDetection.countMutedNoCameraAsInactive,
      notifyTeacherOnInactiveStudents:
        settings.inactiveDetection.notifyTeacherOnInactiveStudents,
      includeInactiveTimeInAttendance:
        settings.inactiveDetection.includeInactiveTimeInAttendance,
      adaptiveQualityEnabled: settings.bandwidthPolicy.adaptiveQualityEnabled,
      lowBandwidthModeEnabled: settings.bandwidthPolicy.lowBandwidthModeEnabled,
      maxStudentVideoQuality: settings.bandwidthPolicy.maxStudentVideoQuality,
      maxScreenShareQuality: settings.bandwidthPolicy.maxScreenShareQuality,
      disableStudentVideoOnPoorNetwork:
        settings.bandwidthPolicy.disableStudentVideoOnPoorNetwork,
      preferAudioOnPoorNetwork:
        settings.bandwidthPolicy.preferAudioOnPoorNetwork,
      showNetworkWarnings: settings.bandwidthPolicy.showNetworkWarnings,
      exportControlsEnabled: settings.exportControls.exportControlsEnabled,
      allowAttendanceExport: settings.exportControls.allowAttendanceExport,
      allowChatExport: settings.exportControls.allowChatExport,
      allowQuestionExport: settings.exportControls.allowQuestionExport,
      allowRecordingDownload: settings.exportControls.allowRecordingDownload,
      includePrivateChatInExports:
        settings.exportControls.includePrivateChatInExports,
      anonymizeStudentExports: settings.exportControls.anonymizeStudentExports,
      exportRetentionDays: settings.exportControls.exportRetentionDays,
      requireExportAuditLog: settings.exportControls.requireExportAuditLog,
    };
  }

  private materialTypesFromText(value: string): string[] {
    return value
      .split(/[\n,]/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
  }

  private parseList(value: string): string[] {
    return value
      .split(/[\n,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private parseCredentials(value: string): ProfileCredential[] {
    return value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [title = '', issuer = '', year = ''] = line
          .split('|')
          .map((item) => item.trim());
        return {
          title,
          ...(issuer ? { issuer } : {}),
          ...(year ? { year } : {}),
        };
      })
      .filter((item) => Boolean(item.title));
  }

  private parseExperience(value: string): ProfileExperience[] {
    return value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [role = '', organization = '', period = '', summary = ''] = line
          .split('|')
          .map((item) => item.trim());
        return {
          role,
          ...(organization ? { organization } : {}),
          ...(period ? { period } : {}),
          ...(summary ? { summary } : {}),
        };
      })
      .filter((item) => Boolean(item.role));
  }

  private parseSocialLinks(value: string): ProfileSocialLink[] {
    return value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [label = '', url = ''] = line
          .split('|')
          .map((item) => item.trim());
        return { label, url };
      })
      .filter((item) => Boolean(item.label && item.url));
  }

  private serializeCredentials(values: readonly ProfileCredential[]): string {
    return values
      .map((item) =>
        [item.title, item.issuer, item.year].filter(Boolean).join(' | '),
      )
      .join('\n');
  }

  private serializeExperience(values: readonly ProfileExperience[]): string {
    return values
      .map((item) =>
        [item.role, item.organization, item.period, item.summary]
          .filter(Boolean)
          .join(' | '),
      )
      .join('\n');
  }

  private serializeSocialLinks(values: readonly ProfileSocialLink[]): string {
    return values
      .map((item) => [item.label, item.url].filter(Boolean).join(' | '))
      .join('\n');
  }

  private initialsImage(name: string, width: number, height: number): string {
    const initials = this.initials(name);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${name} profile image"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#203438"/><stop offset="1" stop-color="#0B7973"/></linearGradient></defs><rect width="${width}" height="${height}" rx="88" fill="url(#g)"/><text x="${width / 2}" y="${height / 2 + 30}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="84" font-weight="800" fill="#fff">${initials}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  private initials(name: string): string {
    return name
      .split(' ')
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function dateTimeInputValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}
