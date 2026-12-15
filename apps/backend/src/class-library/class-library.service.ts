import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClassLibraryArtifactType, ClassLibraryFilterOptions, ClassLibrarySearchQuery, ClassLibrarySearchResponse, ClassLibrarySearchResult } from '@native-sfu/contracts';
import { Model } from 'mongoose';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import {
  AssignmentDocument,
  type AssignmentMongoDocument,
  BatchDocument,
  type BatchMongoDocument,
  ChatMessageDocument,
  type ChatMessageMongoDocument,
  ClassSessionDocument,
  type ClassSessionMongoDocument,
  ClassSessionMaterialDocument,
  type ClassSessionMaterialMongoDocument,
  ClassSessionPostClassThreadStateDocument,
  type ClassSessionPostClassThreadStateMongoDocument,
  ClassSessionWhiteboardStateDocument,
  type ClassSessionWhiteboardStateMongoDocument,
  RecordingDocument,
  type RecordingMongoDocument
} from '../database/schemas';
import { StudentEnrollmentsService } from '../student-enrollments/student-enrollments.service';

const ASSIGNMENT_FIELDS = 'assignmentId sessionId batchId title instructions status createdAt updatedAt dueAt sessionTitle';
type SearchAudience = 'student' | 'teacher' | 'admin';

interface NormalizedSearchQuery extends Required<Pick<ClassLibrarySearchQuery, 'page' | 'limit'>> {
  q: string;
  courseId?: string;
  batchId?: string;
  teacherId?: string;
  dateFrom?: Date;
  dateTo?: Date;
  artifactType?: ClassLibraryArtifactType;
  status?: string;
}

@Injectable()
export class ClassLibraryService {
  constructor(
    @InjectModel(BatchDocument.name) private readonly batches: Model<BatchMongoDocument>,
    @InjectModel(ClassSessionDocument.name) private readonly classSessions: Model<ClassSessionMongoDocument>,
    @InjectModel(ClassSessionMaterialDocument.name) private readonly materials: Model<ClassSessionMaterialMongoDocument>,
    @InjectModel(RecordingDocument.name) private readonly recordings: Model<RecordingMongoDocument>,
    @InjectModel(ClassSessionWhiteboardStateDocument.name) private readonly whiteboardStates: Model<ClassSessionWhiteboardStateMongoDocument>,
    @InjectModel(AssignmentDocument.name) private readonly assignments: Model<AssignmentMongoDocument>,
    @InjectModel(ChatMessageDocument.name) private readonly chatMessages: Model<ChatMessageMongoDocument>,
    @InjectModel(ClassSessionPostClassThreadStateDocument.name)
    private readonly postClassThreadStates: Model<ClassSessionPostClassThreadStateMongoDocument>,
    private readonly studentEnrollments: StudentEnrollmentsService
  ) {}

  async filterOptions(user: AuthenticatedUser, includeStudents = false): Promise<ClassLibraryFilterOptions> {
    const audience = this.audienceFor(user);
    const batches = await this.accessibleBatches(user, this.normalizeQuery({}), audience);
    const courses = new Map<string, { id: string; label: string }>();
    for (const batch of batches) {
      if (batch.courseId) courses.set(batch.courseId, { id: batch.courseId, label: batch.courseName?.trim() || `Course for ${batch.name}` });
    }
    return {
      courses: [...courses.values()].map((course) => ({
        ...course,
        label: [...courses.values()].filter((other) => other.label === course.label).length > 1
          ? `${course.label} · ${batches.find((batch) => batch.courseId === course.id)?.name}` : course.label
      })).sort((a, b) => a.label.localeCompare(b.label)),
      batches: batches.map((batch) => ({ id: batch.id, label: batch.name, ...(batch.courseId ? { courseId: batch.courseId } : {}) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      ...(includeStudents && audience === 'teacher' ? { students: await this.studentEnrollments.listFilterStudents(batches.map((batch) => batch.id)) } : {})
    };
  }

  async search(query: ClassLibrarySearchQuery, user: AuthenticatedUser, options: { adminOnly?: boolean } = {}): Promise<ClassLibrarySearchResponse> {
    if (options.adminOnly && !this.isAdmin(user)) {
      throw new ForbiddenException('Only administrators can search the admin class library.');
    }
    const normalized = this.normalizeQuery(query);
    const audience = this.audienceFor(user);
    const batches = await this.accessibleBatches(user, normalized, audience);
    if (!batches.length) {
      return this.emptyResponse(normalized);
    }

    const batchMap = new Map(batches.map(batch => [batch.id, batch]));
    const sessionFilter: Record<string, unknown> = {
      batchId: { $in: [...batchMap.keys()] }, status: 'completed',
    };
    if (normalized.dateFrom || normalized.dateTo) {
      const range = {
        ...(normalized.dateFrom ? { $gte: normalized.dateFrom } : {}),
        ...(normalized.dateTo ? { $lte: normalized.dateTo } : {}),
      };
      sessionFilter.$or = [{ completedAt: range }, { completedAt: null, scheduledAt: range }];
    }

    const start = (normalized.page - 1) * normalized.limit;
    const response = { page: normalized.page, limit: normalized.limit, query: this.responseQuery(normalized) };
    const sessionFields = 'batchId teacherId title sessionNumber durationMinutes status createdAt updatedAt scheduledAt completedAt';
    if (normalized.artifactType === 'session' && !normalized.q) {
      if (normalized.status && normalized.status !== 'completed') return this.emptyResponse(normalized);
      const [rows, total] = await Promise.all([
        this.classSessions.find(sessionFilter).select(sessionFields)
          .sort({ updatedAt: -1, _id: 1 }).skip(start).limit(normalized.limit).exec(),
        this.classSessions.countDocuments(sessionFilter).exec(),
      ]);
      return { ...response, total, items: rows.map(row => this.sessionResult(row, batchMap.get(row.batchId), audience)) };
    }

    // A keyword may match a computed title, a tag or metadata from several
    // collections. Keep only the best matches needed to serve the requested page.
    const keep = start + normalized.limit;
    const results: ClassLibrarySearchResult[] = [];
    const compare = (a: ClassLibrarySearchResult, b: ClassLibrarySearchResult) => this.compareResults(a, b, normalized.q);
    let total = 0;
    const add = (result: ClassLibrarySearchResult) => {
      if (!this.matchesStatus(result, normalized) || !this.matchesText(result, normalized.q)) return;
      total++;
      results.push(result);
      if (results.length >= keep + Math.max(keep, 256)) {
        results.sort(compare);
        results.length = keep;
      }
    };

    const parentBatches = new Set<string>();
    const sessions = this.classSessions.find(sessionFilter).select(sessionFields).cursor({ batchSize: 200 });
    try {
      await sessions.eachAsync(async rows => {
        const byId = new Map(rows.map(row => [row.id, row]));
        for (const row of rows) {
          parentBatches.add(row.batchId);
          if (this.includeType(normalized, 'session')) add(this.sessionResult(row, batchMap.get(row.batchId), audience));
        }
        const filter = {
          batchId: { $in: [...new Set(rows.map(row => row.batchId))] },
          sessionId: { $in: [...byId.keys()] },
        };
        const published = audience === 'student' ? { publishedAt: { $exists: true }, unpublishedAt: { $exists: false } } : {};
        const visible = audience === 'student' ? { status: 'published' } : {};
        const parent = (item: { sessionId?: string; batchId?: string }) => {
          const row = byId.get(item.sessionId ?? '');
          return row && row.batchId === item.batchId ? row : undefined;
        };
        // Project only the fields used in a result. Never fetch board drawing data,
        // storage paths, private messages or Q&A bodies to build the search page.
        if (this.includeType(normalized, 'material')) {
          const access = audience === 'student' ? { $or: [{ shared: true }, published] } : {};
          for await (const doc of this.materials.find({ ...filter, ...access, deletedAt: { $exists: false } })
            .select('materialId sessionId batchId title description fileName kind shared publishedAt unpublishedAt createdAt updatedAt source url size').cursor()) {
            const session = parent(doc);
            if (session) add(this.materialResult(doc, batchMap.get(session.batchId), session, audience));
          }
        }
        if (this.includeType(normalized, 'recording')) {
          for await (const doc of this.recordings.find({ ...filter, ...published })
            .select('recordingId sessionId batchId scope status createdAt updatedAt durationSeconds publishedAt unpublishedAt').cursor()) {
            const session = parent(doc);
            if (session) add(this.recordingResult(doc, batchMap.get(session.batchId), session, audience));
          }
        }
        if (this.includeType(normalized, 'whiteboard')) {
          for await (const doc of this.whiteboardStates.find({ ...filter, ...published })
            .select('sessionId batchId pages.title pages.tags publishedAt unpublishedAt createdAt updatedAt pageCount elementCount snapshotVersion').cursor()) {
            const session = parent(doc);
            if (session) add(this.whiteboardResult(doc, batchMap.get(session.batchId), session, audience));
          }
        }
        if (this.includeType(normalized, 'assignment')) {
          for await (const doc of this.assignments.find({ ...filter, ...visible, deletedAt: { $exists: false } })
            .select(ASSIGNMENT_FIELDS).cursor()) {
            const session = parent(doc);
            if (session) add(this.assignmentResult(doc, batchMap.get(session.batchId), session, audience));
          }
        }
        if (this.includeType(normalized, 'announcement')) {
          for await (const doc of this.chatMessages.find({ ...filter, scope: 'broadcast', deletedAt: { $exists: false } })
            .select('sessionId batchId message context createdAt updatedAt senderName senderRole senderId').cursor()) {
            const session = parent(doc);
            if (session) add(this.announcementResult(doc, batchMap.get(session.batchId), session, audience));
          }
        }
        if (this.includeType(normalized, 'qna')) {
          const own = audience === 'student' ? { studentId: user.sub } : {};
          for await (const doc of this.postClassThreadStates.find({ ...filter, ...own })
            .select('sessionId batchId studentId answered important followUp createdAt updatedAt').cursor()) {
            const session = parent(doc);
            if (session) add(this.qnaResult(doc, batchMap.get(session.batchId), session, audience));
          }
        }
      }, { batchSize: 200 });
    } finally {
      await sessions.close();
    }

    // An assignment attached to the whole group must appear once, even if the
    // group's completed sessions span many cursor batches.
    if (parentBatches.size && this.includeType(normalized, 'assignment')) {
      for await (const doc of this.assignments.find({
        batchId: { $in: [...parentBatches] }, sessionId: { $exists: false }, deletedAt: { $exists: false },
        ...(audience === 'student' ? { status: 'published' } : {}),
      }).select(ASSIGNMENT_FIELDS).cursor()) {
        add(this.assignmentResult(doc, batchMap.get(doc.batchId), undefined, audience));
      }
    }
    results.sort(compare);
    return { ...response, items: results.slice(start, keep), total };
  }

  private async accessibleBatches(
    user: AuthenticatedUser,
    query: NormalizedSearchQuery,
    audience: SearchAudience
  ): Promise<BatchMongoDocument[]> {
    const filter: Record<string, unknown> = { deletedAt: { $exists: false } };
    if (query.batchId) {
      filter._id = query.batchId;
    }
    if (query.courseId) {
      filter.courseId = query.courseId;
    }
    if (query.teacherId) {
      filter.teacherId = query.teacherId;
    }
    if (audience === 'teacher') {
      filter.teacherId = user.sub;
    }
    if (audience === 'student') {
      const batchIds = await this.studentEnrollments.listStudentClassHistoryBatchIds(user.sub);
      if (!batchIds.length || (query.batchId && !batchIds.includes(query.batchId))) return [];
      filter._id = query.batchId ?? { $in: batchIds };
    }
    return this.batches.find(filter).select('teacherId name courseName courseId').exec();
  }

  private sessionResult(session: ClassSessionMongoDocument, batch: BatchMongoDocument | undefined, audience: SearchAudience): ClassLibrarySearchResult {
    return this.baseResult({
      id: `session:${session.id}`,
      artifactType: 'session',
      title: session.title,
      description: `${batch?.name ?? 'Class'} session ${session.sessionNumber}`,
      session,
      batch,
      status: session.status,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      scheduledAt: session.scheduledAt,
      completedAt: session.completedAt,
      detailUrl: this.sessionDetailUrl(session.id, session.batchId, audience),
      metadata: { sessionNumber: session.sessionNumber, durationMinutes: session.durationMinutes }
    });
  }

  private materialResult(
    material: ClassSessionMaterialMongoDocument,
    batch: BatchMongoDocument | undefined,
    session: ClassSessionMongoDocument | undefined,
    audience: SearchAudience
  ): ClassLibrarySearchResult {
    return this.baseResult({
      id: `material:${material.materialId}`,
      artifactType: 'material',
      title: material.title,
      description: material.description ?? material.fileName ?? material.kind,
      session,
      batch,
      status: this.publishedStatus(Boolean(material.shared || (material.publishedAt && !material.unpublishedAt))),
      createdAt: material.createdAt,
      updatedAt: material.updatedAt,
      targetUrl: material.source === 'upload'
        ? `/api/v1/class-sessions/${encodeURIComponent(material.sessionId)}/materials/${encodeURIComponent(material.materialId)}/download`
        : material.url,
      detailUrl: this.sessionDetailUrl(material.sessionId, material.batchId, audience),
      metadata: { kind: material.kind, source: material.source, fileName: material.fileName ?? null, size: material.size ?? null }
    });
  }

  private recordingResult(
    recording: RecordingMongoDocument,
    batch: BatchMongoDocument | undefined,
    session: ClassSessionMongoDocument | undefined,
    audience: SearchAudience
  ): ClassLibrarySearchResult {
    const recordingId = recording.recordingId ?? recording.id;
    return this.baseResult({
      id: `recording:${recordingId}`,
      artifactType: 'recording',
      title: `${session?.title ?? 'Class recording'} recording`,
      description: `${recording.scope} · ${recording.status}`,
      session,
      batch,
      status: recording.status,
      createdAt: recording.createdAt,
      updatedAt: recording.updatedAt,
      targetUrl: audience === 'admin' && recordingId ? `/recordings/${encodeURIComponent(recordingId)}` : undefined,
      detailUrl: recording.sessionId ? this.sessionDetailUrl(recording.sessionId, recording.batchId ?? session?.batchId, audience) : undefined,
      metadata: {
        scope: recording.scope,
        durationSeconds: recording.durationSeconds ?? null,
        published: Boolean(recording.publishedAt && !recording.unpublishedAt)
      }
    });
  }

  private whiteboardResult(
    state: ClassSessionWhiteboardStateMongoDocument,
    batch: BatchMongoDocument | undefined,
    session: ClassSessionMongoDocument | undefined,
    audience: SearchAudience
  ): ClassLibrarySearchResult {
    const pageTitles = (state.pages ?? []).map((page) => page.title).filter(Boolean).join(', ');
    const tags = (state.pages ?? []).flatMap((page) => page.tags ?? []).filter(Boolean).join(', ');
    return this.baseResult({
      id: `whiteboard:${state.sessionId}`,
      artifactType: 'whiteboard',
      title: `${session?.title ?? 'Class'} whiteboard notes`,
      description: pageTitles || tags || 'Saved whiteboard snapshot',
      session,
      batch,
      status: this.publishedStatus(Boolean(state.publishedAt && !state.unpublishedAt)),
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
      detailUrl: audience === 'admin' ? `/whiteboards/${encodeURIComponent(state.sessionId)}` : this.sessionDetailUrl(state.sessionId, state.batchId, audience),
      metadata: {
        pages: state.pageCount,
        elements: state.elementCount,
        snapshotVersion: state.snapshotVersion,
        tags: tags || null
      }
    });
  }

  private assignmentResult(
    assignment: AssignmentMongoDocument,
    batch: BatchMongoDocument | undefined,
    session: ClassSessionMongoDocument | undefined,
    audience: SearchAudience
  ): ClassLibrarySearchResult {
    return this.baseResult({
      id: `assignment:${assignment.assignmentId}`,
      artifactType: 'assignment',
      title: assignment.title,
      description: this.preview(assignment.instructions, 220),
      session,
      batch,
      status: assignment.status,
      createdAt: assignment.createdAt,
      updatedAt: assignment.updatedAt,
      detailUrl: audience === 'student'
        ? `/student/assignments/${encodeURIComponent(assignment.assignmentId)}`
        : assignment.sessionId
          ? this.sessionDetailUrl(assignment.sessionId, assignment.batchId, audience)
          : `/teacher/dashboard/batches/${encodeURIComponent(assignment.batchId)}`,
      metadata: {
        dueAt: assignment.dueAt?.toISOString() ?? null,
        sessionTitle: assignment.sessionTitle ?? null
      }
    });
  }

  private announcementResult(
    message: ChatMessageMongoDocument,
    batch: BatchMongoDocument | undefined,
    session: ClassSessionMongoDocument | undefined,
    audience: SearchAudience
  ): ClassLibrarySearchResult {
    return this.baseResult({
      id: `announcement:${message.id}`,
      artifactType: 'announcement',
      title: `Announcement: ${session?.title ?? batch?.name ?? 'Class'}`,
      description: this.preview(message.message, 220),
      excerpt: this.preview(message.message, 180),
      session,
      batch,
      status: message.context === 'post_class' ? 'post_class' : 'live',
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
      detailUrl: message.sessionId ? this.sessionDetailUrl(message.sessionId, message.batchId, audience) : undefined,
      metadata: { senderName: message.senderName, context: message.context }
    });
  }

  private qnaResult(
    state: ClassSessionPostClassThreadStateMongoDocument,
    batch: BatchMongoDocument | undefined,
    session: ClassSessionMongoDocument | undefined,
    audience: SearchAudience
  ): ClassLibrarySearchResult {
    const status = state.answered ? 'answered' : 'unanswered';
    return this.baseResult({
      id: `qna:${state.sessionId}:${state.studentId}`,
      artifactType: 'qna',
      title: `Post-class Q&A: ${session?.title ?? batch?.name ?? 'Class'}`,
      description: [
        status,
        state.important ? 'important' : '',
        state.followUp ? 'follow-up' : ''
      ].filter(Boolean).join(' · '),
      session,
      batch,
      status,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
      detailUrl: this.sessionDetailUrl(state.sessionId, state.batchId, audience),
      metadata: {
        answered: state.answered,
        important: state.important,
        followUp: state.followUp,
        studentId: audience === 'student' ? 'self' : state.studentId
      }
    });
  }

  private baseResult(input: {
    id: string;
    artifactType: ClassLibraryArtifactType;
    title: string;
    description?: string;
    excerpt?: string;
    session?: ClassSessionMongoDocument;
    batch?: BatchMongoDocument;
    status?: string;
    detailUrl?: string;
    targetUrl?: string;
    createdAt?: Date;
    updatedAt?: Date;
    scheduledAt?: Date;
    completedAt?: Date;
    metadata?: Record<string, string | number | boolean | null | undefined>;
  }): ClassLibrarySearchResult {
    const metadata: Record<string, string | number | boolean | null> = {};
    for (const [key, value] of Object.entries(input.metadata ?? {})) {
      if (value !== undefined) {
        metadata[key] = value;
      }
    }
    return {
      id: input.id,
      artifactType: input.artifactType,
      title: input.title,
      ...(input.description ? { description: input.description } : {}),
      ...(input.excerpt ? { excerpt: input.excerpt } : {}),
      ...(input.session?.id ? { sessionId: input.session.id } : {}),
      ...(input.batch?.id ? { batchId: input.batch.id } : input.session?.batchId ? { batchId: input.session.batchId } : {}),
      ...(input.batch?.name ? { batchName: input.batch.name } : {}),
      ...(input.batch?.courseId ? { courseId: input.batch.courseId } : {}),
      ...(input.batch?.courseName ? { courseName: input.batch.courseName } : {}),
      ...(input.session?.teacherId ?? input.batch?.teacherId ? { teacherId: input.session?.teacherId ?? input.batch?.teacherId } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.detailUrl ? { detailUrl: input.detailUrl } : {}),
      ...(input.targetUrl ? { targetUrl: input.targetUrl } : {}),
      createdAt: this.dateToIso(input.createdAt ?? input.updatedAt ?? input.session?.scheduledAt ?? new Date(0)),
      ...(input.updatedAt ? { updatedAt: this.dateToIso(input.updatedAt) } : {}),
      ...(input.scheduledAt ?? input.session?.scheduledAt ? { scheduledAt: this.dateToIso(input.scheduledAt ?? input.session?.scheduledAt) } : {}),
      ...(input.completedAt ?? input.session?.completedAt ? { completedAt: this.dateToIso(input.completedAt ?? input.session?.completedAt) } : {}),
      ...(Object.keys(metadata).length ? { metadata } : {})
    };
  }

  private normalizeQuery(query: ClassLibrarySearchQuery): NormalizedSearchQuery {
    const page = this.toBoundedNumber(query.page, 1, 1, Math.floor(Number.MAX_SAFE_INTEGER / 50));
    const limit = this.toBoundedNumber(query.limit, 20, 1, 50);
    const artifactType = query.artifactType && query.artifactType !== 'all' ? query.artifactType : undefined;
    return {
      q: this.cleanString(query.q).slice(0, 120),
      page,
      limit,
      ...(this.cleanString(query.courseId) ? { courseId: this.cleanString(query.courseId) } : {}),
      ...(this.cleanString(query.batchId) ? { batchId: this.cleanString(query.batchId) } : {}),
      ...(this.cleanString(query.teacherId) ? { teacherId: this.cleanString(query.teacherId) } : {}),
      ...(this.parseDate(query.dateFrom) ? { dateFrom: this.parseDate(query.dateFrom) } : {}),
      ...(this.parseDate(query.dateTo, true) ? { dateTo: this.parseDate(query.dateTo, true) } : {}),
      ...(artifactType ? { artifactType } : {}),
      ...(this.cleanString(query.status) ? { status: this.cleanString(query.status).toLowerCase() } : {})
    };
  }

  private responseQuery(query: NormalizedSearchQuery): ClassLibrarySearchQuery {
    return {
      ...(query.q ? { q: query.q } : {}),
      ...(query.courseId ? { courseId: query.courseId } : {}),
      ...(query.batchId ? { batchId: query.batchId } : {}),
      ...(query.teacherId ? { teacherId: query.teacherId } : {}),
      ...(query.dateFrom ? { dateFrom: query.dateFrom.toISOString() } : {}),
      ...(query.dateTo ? { dateTo: query.dateTo.toISOString() } : {}),
      ...(query.artifactType ? { artifactType: query.artifactType } : {}),
      ...(query.status ? { status: query.status } : {}),
      page: query.page,
      limit: query.limit
    };
  }

  private includeType(query: NormalizedSearchQuery, artifactType: ClassLibraryArtifactType): boolean {
    return !query.artifactType || query.artifactType === artifactType;
  }

  private matchesStatus(result: ClassLibrarySearchResult, query: NormalizedSearchQuery): boolean {
    return !query.status || (result.status ?? '').toLowerCase() === query.status;
  }

  private matchesText(result: ClassLibrarySearchResult, query: string): boolean {
    if (!query) {
      return true;
    }
    const haystack = [
      result.artifactType,
      result.title,
      result.description,
      result.excerpt,
      result.batchName,
      result.courseName,
      result.status,
      ...Object.values(result.metadata ?? {}).map((value) => String(value ?? ''))
    ].join(' ').toLowerCase();
    return haystack.includes(query.toLowerCase());
  }

  private compareResults(left: ClassLibrarySearchResult, right: ClassLibrarySearchResult, query: string): number {
    if (query) {
      const scoreDelta = this.score(right, query) - this.score(left, query);
      if (scoreDelta !== 0) {
        return scoreDelta;
      }
    }
    return Date.parse(right.updatedAt ?? right.completedAt ?? right.createdAt) - Date.parse(left.updatedAt ?? left.completedAt ?? left.createdAt)
      || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  }

  private score(result: ClassLibrarySearchResult, query: string): number {
    const needle = query.toLowerCase();
    let score = 0;
    if (result.title.toLowerCase().includes(needle)) score += 40;
    if ((result.description ?? '').toLowerCase().includes(needle)) score += 16;
    if ((result.batchName ?? '').toLowerCase().includes(needle)) score += 10;
    if ((result.courseName ?? '').toLowerCase().includes(needle)) score += 10;
    if ((result.status ?? '').toLowerCase().includes(needle)) score += 6;
    return score;
  }

  private sessionDetailUrl(sessionId: string, batchId: string | undefined, audience: SearchAudience): string {
    if (audience === 'admin') {
      return `/class-sessions/${encodeURIComponent(sessionId)}`;
    }
    if (audience === 'student') {
      return `/student/classes/completed/${encodeURIComponent(sessionId)}`;
    }
    return `/teacher/dashboard/batches/${encodeURIComponent(batchId ?? '')}`;
  }

  private publishedStatus(published: boolean): string {
    return published ? 'published' : 'draft';
  }

  private preview(value: string | undefined, maxLength: number): string {
    const text = (value ?? '').replace(/\s+/g, ' ').trim();
    return text.length > maxLength ? `${text.slice(0, maxLength - 1)}...` : text;
  }

  private cleanString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  private parseDate(value: unknown, endOfDay = false): Date | undefined {
    const text = this.cleanString(value);
    if (!text) {
      return undefined;
    }
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) {
      return undefined;
    }
    if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(text)) {
      date.setUTCHours(23, 59, 59, 999);
    }
    return date;
  }

  private toBoundedNumber(value: unknown, fallback: number, min: number, max: number): number {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, Math.trunc(numeric)));
  }

  private audienceFor(user: AuthenticatedUser): SearchAudience {
    if (this.isAdmin(user)) {
      return 'admin';
    }
    if (this.hasRole(user, 'TEACHER')) {
      return 'teacher';
    }
    return 'student';
  }

  private isAdmin(user: AuthenticatedUser): boolean {
    return this.hasRole(user, 'ADMIN') || this.hasRole(user, 'SUPER_ADMIN');
  }

  private hasRole(user: AuthenticatedUser, role: string): boolean {
    return user.roles.map((item) => item.toUpperCase()).includes(role);
  }

  private dateToIso(value: Date | undefined): string {
    return value ? value.toISOString() : new Date(0).toISOString();
  }

  private emptyResponse(query: NormalizedSearchQuery): ClassLibrarySearchResponse {
    return {
      items: [],
      page: query.page,
      limit: query.limit,
      total: 0,
      query: this.responseQuery(query)
    };
  }
}
