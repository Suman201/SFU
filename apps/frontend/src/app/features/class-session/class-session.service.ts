import { QUIET_ERROR } from '@sapiovian/error-ui';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  ChatAttachment,
  ChatHistoryResponse,
  ChatMessage,
  ChatMessageScope,
  ChatReadState,
  ChatThreadSummaryResponse,
  Assignment,
  AssignmentDetailResponse,
  AssignmentSubmission,
  AssignmentSubmissionListResponse,
  ClassSessionMaterial,
  ClassLibraryFilterOptions,
  ClassLibrarySearchQuery,
  ClassLibrarySearchResponse,
  ClassSessionPostClassThreadWorkflow,
  ClassSessionPostClassWorkspace,
  ClassSessionReport,
  ClassSessionTimelineCategory,
  ClassSessionTimelineResponse,
  CreateAssignmentRequest,
  CreateClassSessionMaterialLinkRequest,
  CreatePostClassAnnouncementRequest,
  CreateWhiteboardMemoryCheckpointRequest,
  LiveClassSettings,
  PostClassAnnouncementResponse,
  PostClassArtifactPublishRequest,
  PreviousWhiteboardMemoryListResponse,
  Recording,
  RecordingPlaybackProgress,
  RecordingPlaybackProgressUpdateRequest,
  RestorePreviousWhiteboardMemoryRequest,
  RestoreWhiteboardMemoryVersionRequest,
  SaveWhiteboardMemoryRequest,
  SendPostClassQuestionRequest,
  StudentAssignmentListResponse,
  StudentCompletedClassDetailResponse,
  StudentCompletedClassSessionListResponse,
  StudentProgressResponse,
  SubmitAssignmentRequest,
  CreateSupportRequestRequest,
  SupportRequest,
  SupportRequestListQuery,
  SupportRequestListResponse,
  TeacherAnalyticsQuery,
  TeacherAnalyticsResponse,
  TeacherAssignmentListResponse,
  UpdateAssignmentRequest,
  UpdatePostClassQuestionStateRequest,
  ReviewAssignmentSubmissionRequest,
  WhiteboardParticipation,
  BoardReplayBatch,
  PracticeBoardState,
  PracticeBoardSummary,
  WhiteboardMemorySnapshot,
  WhiteboardMemoryPageSearchResponse,
  WhiteboardMemoryState,
  WhiteboardMemoryVersion,
  WhiteboardMemoryVersionListResponse
} from '@native-sfu/contracts';
import { Observable, firstValueFrom, map, retry, throwError, timeout, TimeoutError, timer } from 'rxjs';
import { API_BASE_URL } from '../../core/services/app-environment';

export type ClassSessionStatus = 'scheduled' | 'live' | 'completed' | 'cancelled';
export type ClassroomRole = 'teacher' | 'student' | 'admin';

export interface ClassroomParticipant {
  id: string;
  userId: string;
  displayName: string;
  role: ClassroomRole;
}

export interface ClassroomPayload {
  sessionId: string;
  batchId: string;
  teacherId: string;
  title: string;
  sessionNumber: number;
  scheduledAt: string;
  durationMinutes: number;
  status: ClassSessionStatus;
  roomId: string;
  chatChannelId: string;
  whiteboardChannelId: string;
  channels: {
    chat: string;
    whiteboard: string;
  };
  role: ClassroomRole;
  canJoin: boolean;
  participants: ClassroomParticipant[];
  activeRecording?: Recording;
  latestRecording?: Recording;
  resolvedLiveSettings: LiveClassSettings;
  startedAt?: string;
  completedAt?: string;
}

export type ClassSessionChatMessage = ChatMessage;

interface ApiEnvelope<T> {
  success?: boolean;
  message?: string;
  data?: T;
}

@Injectable({ providedIn: 'root' })
export class ClassSessionService {
  private readonly http = inject(HttpClient);

  getCurrentForBatch(batchId: string, quiet = false): Observable<ClassroomPayload> {
    return this.http
      .get<ClassroomPayload | ApiEnvelope<ClassroomPayload>>(`${API_BASE_URL}/class-sessions/batches/${encodeURIComponent(batchId)}/current`, {context:new HttpContext().set(QUIET_ERROR,quiet)})
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getSession(sessionId: string, batchId?: string): Observable<ClassroomPayload> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}`);
    if (batchId) {
      url.searchParams.set('batchId', batchId);
    }
    return this.http.get<ClassroomPayload | ApiEnvelope<ClassroomPayload>>(url.toString()).pipe(map((response) => this.unwrapResponse(response)));
  }

  getTimeline(
    sessionId: string,
    options: { batchId?: string; before?: string; limit?: number; category?: ClassSessionTimelineCategory | 'all' } = {}
  ): Observable<ClassSessionTimelineResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/timeline`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    if (options.before) {
      url.searchParams.set('before', options.before);
    }
    if (options.limit) {
      url.searchParams.set('limit', String(options.limit));
    }
    if (options.category && options.category !== 'all') {
      url.searchParams.set('category', options.category);
    }
    return this.http
      .get<ClassSessionTimelineResponse | ApiEnvelope<ClassSessionTimelineResponse>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getClassSessionReport(sessionId: string, options: { batchId?: string } = {}): Observable<ClassSessionReport> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/report`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http.get<ClassSessionReport | ApiEnvelope<ClassSessionReport>>(url.toString()).pipe(map((response) => this.unwrapResponse(response)));
  }

  downloadClassSessionReportCsv(sessionId: string, options: { batchId?: string } = {}): Observable<Blob> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/report/export.csv`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http.get(url.toString(), { responseType: 'blob' });
  }

  getClassLibraryFilterOptions(includeStudents = false): Observable<ClassLibraryFilterOptions> {
    return this.http.get<ClassLibraryFilterOptions | ApiEnvelope<ClassLibraryFilterOptions>>(
      `${API_BASE_URL}/class-library/filter-options${includeStudents ? '?includeStudents=true' : ''}`
    ).pipe(map((response) => this.unwrapResponse(response)));
  }

  searchClassLibrary(query: ClassLibrarySearchQuery = {}): Observable<ClassLibrarySearchResponse> {
    const url = new URL(`${API_BASE_URL}/class-library/search`);
    this.appendQuery(url, query);
    return this.http
      .get<ClassLibrarySearchResponse | ApiEnvelope<ClassLibrarySearchResponse>>(url.toString(), {context:new HttpContext().set(QUIET_ERROR,true)})
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  createSupportRequest(request: CreateSupportRequestRequest): Observable<SupportRequest> {
    return this.http
      .post<SupportRequest | ApiEnvelope<SupportRequest>>(`${API_BASE_URL}/support/requests`, request)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  listMySupportRequests(query: SupportRequestListQuery = {}): Observable<SupportRequestListResponse> {
    const url = new URL(`${API_BASE_URL}/support/requests`);
    this.appendQuery(url, query);
    return this.http
      .get<SupportRequestListResponse | ApiEnvelope<SupportRequestListResponse>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getMySupportRequest(requestId: string): Observable<SupportRequest> {
    return this.http
      .get<SupportRequest | ApiEnvelope<SupportRequest>>(`${API_BASE_URL}/support/requests/${encodeURIComponent(requestId)}`)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getTeacherAnalytics(query: TeacherAnalyticsQuery = {}): Observable<TeacherAnalyticsResponse> {
    const url = new URL(`${API_BASE_URL}/teacher/analytics`);
    this.appendQuery(url, query);
    return this.http
      .get<TeacherAnalyticsResponse | ApiEnvelope<TeacherAnalyticsResponse>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getPostClassWorkspace(sessionId: string, options: { batchId?: string } = {}): Observable<ClassSessionPostClassWorkspace> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/post-class-workspace`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http
      .get<ClassSessionPostClassWorkspace | ApiEnvelope<ClassSessionPostClassWorkspace>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  updatePostClassQuestionState(sessionId: string, request: UpdatePostClassQuestionStateRequest): Observable<ClassSessionPostClassThreadWorkflow> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/post-class-workspace/questions`);
    if (request.batchId) {
      url.searchParams.set('batchId', request.batchId);
    }
    return this.http
      .patch<ClassSessionPostClassThreadWorkflow | ApiEnvelope<ClassSessionPostClassThreadWorkflow>>(url.toString(), request)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  createPostClassAnnouncement(sessionId: string, request: CreatePostClassAnnouncementRequest): Observable<PostClassAnnouncementResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/post-class-workspace/announcements`);
    if (request.batchId) {
      url.searchParams.set('batchId', request.batchId);
    }
    return this.http
      .post<PostClassAnnouncementResponse | ApiEnvelope<PostClassAnnouncementResponse>>(url.toString(), request)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  publishPostClassMaterial(sessionId: string, materialId: string, request: PostClassArtifactPublishRequest): Observable<ClassSessionMaterial> {
    return this.postPostClassArtifact<ClassSessionMaterial>(sessionId, `materials/${encodeURIComponent(materialId)}/publish`, request);
  }

  unpublishPostClassMaterial(sessionId: string, materialId: string, request: PostClassArtifactPublishRequest): Observable<ClassSessionMaterial> {
    return this.postPostClassArtifact<ClassSessionMaterial>(sessionId, `materials/${encodeURIComponent(materialId)}/unpublish`, request);
  }

  publishPostClassRecording(sessionId: string, recordingId: string, request: PostClassArtifactPublishRequest): Observable<Recording> {
    return this.postPostClassArtifact<Recording>(sessionId, `recordings/${encodeURIComponent(recordingId)}/publish`, request);
  }

  unpublishPostClassRecording(sessionId: string, recordingId: string, request: PostClassArtifactPublishRequest): Observable<Recording> {
    return this.postPostClassArtifact<Recording>(sessionId, `recordings/${encodeURIComponent(recordingId)}/unpublish`, request);
  }

  publishPostClassWhiteboard(sessionId: string, request: PostClassArtifactPublishRequest): Observable<ClassSessionPostClassWorkspace['whiteboard']> {
    return this.postPostClassArtifact<ClassSessionPostClassWorkspace['whiteboard']>(sessionId, 'whiteboard/publish', request);
  }

  unpublishPostClassWhiteboard(sessionId: string, request: PostClassArtifactPublishRequest): Observable<ClassSessionPostClassWorkspace['whiteboard']> {
    return this.postPostClassArtifact<ClassSessionPostClassWorkspace['whiteboard']>(sessionId, 'whiteboard/unpublish', request);
  }

  listCompletedStudentSessions(options: { page?: number; limit?: number; batchId?: string; courseId?: string; quiet?: boolean } = {}): Observable<StudentCompletedClassSessionListResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/student/completed`);
    if (options.page) {
      url.searchParams.set('page', String(options.page));
    }
    if (options.limit) {
      url.searchParams.set('limit', String(options.limit));
    }
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    if (options.courseId) {
      url.searchParams.set('courseId', options.courseId);
    }
    return this.http
      .get<StudentCompletedClassSessionListResponse | ApiEnvelope<StudentCompletedClassSessionListResponse>>(url.toString(), { context: new HttpContext().set(QUIET_ERROR, options.quiet ?? false) })
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getStudentProgress(quiet = false): Observable<StudentProgressResponse> {
    return this.http
      .get<StudentProgressResponse | ApiEnvelope<StudentProgressResponse>>(`${API_BASE_URL}/class-sessions/student/progress`, { context: new HttpContext().set(QUIET_ERROR, quiet) })
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getCompletedStudentSessionDetail(sessionId: string, batchId?: string, quiet = false): Observable<StudentCompletedClassDetailResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/student/completed/${encodeURIComponent(sessionId)}`);
    if (batchId) {
      url.searchParams.set('batchId', batchId);
    }
    return this.http
      .get<StudentCompletedClassDetailResponse | ApiEnvelope<StudentCompletedClassDetailResponse>>(url.toString(), { context: new HttpContext().set(QUIET_ERROR, quiet) })
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  updateRecordingPlaybackProgress(recordingId: string, request: RecordingPlaybackProgressUpdateRequest): Observable<RecordingPlaybackProgress> {
    return this.http
      .post<RecordingPlaybackProgress | ApiEnvelope<RecordingPlaybackProgress>>(
        `${API_BASE_URL}/recordings/${encodeURIComponent(recordingId)}/playback-progress`,
        request
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  sendPostClassQuestion(sessionId: string, request: SendPostClassQuestionRequest): Observable<ClassSessionChatMessage> {
    const url = new URL(`${API_BASE_URL}/class-sessions/student/completed/${encodeURIComponent(sessionId)}/questions`);
    if (request.batchId) {
      url.searchParams.set('batchId', request.batchId);
    }
    return this.http
      .post<ClassSessionChatMessage | ApiEnvelope<ClassSessionChatMessage>>(url.toString(), request)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getPostClassChatSummary(sessionId: string, options: { batchId?: string } = {}): Observable<ChatThreadSummaryResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/post-class-chat/summary`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http
      .get<ChatThreadSummaryResponse | ApiEnvelope<ChatThreadSummaryResponse>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  listTeacherAssignments(options: { batchId?: string; sessionId?: string } = {}): Observable<TeacherAssignmentListResponse> {
    const url = new URL(`${API_BASE_URL}/teacher/assignments`);
    if (options.batchId) url.searchParams.set('batchId', options.batchId);
    if (options.sessionId) url.searchParams.set('sessionId', options.sessionId);
    return this.http.get<TeacherAssignmentListResponse | ApiEnvelope<TeacherAssignmentListResponse>>(url.toString()).pipe(map((response) => this.unwrapResponse(response)));
  }

  createAssignment(request: CreateAssignmentRequest): Observable<Assignment> {
    return this.http.post<Assignment | ApiEnvelope<Assignment>>(`${API_BASE_URL}/assignments`, request).pipe(map((response) => this.unwrapResponse(response)));
  }

  updateAssignment(assignmentId: string, request: UpdateAssignmentRequest): Observable<Assignment> {
    return this.http
      .patch<Assignment | ApiEnvelope<Assignment>>(`${API_BASE_URL}/assignments/${encodeURIComponent(assignmentId)}`, request)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  uploadAssignmentFiles(assignmentId: string, files: File[]): Observable<Assignment> {
    const form = new FormData();
    for (const file of files) {
      form.append('files', file);
    }
    return this.http
      .post<Assignment | ApiEnvelope<Assignment>>(`${API_BASE_URL}/assignments/${encodeURIComponent(assignmentId)}/attachments`, form)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  listAssignmentSubmissions(assignmentId: string): Observable<AssignmentSubmissionListResponse> {
    return this.http
      .get<AssignmentSubmissionListResponse | ApiEnvelope<AssignmentSubmissionListResponse>>(
        `${API_BASE_URL}/assignments/${encodeURIComponent(assignmentId)}/submissions`
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  reviewAssignmentSubmission(
    assignmentId: string,
    submissionId: string,
    request: ReviewAssignmentSubmissionRequest
  ): Observable<AssignmentSubmission> {
    return this.http
      .patch<AssignmentSubmission | ApiEnvelope<AssignmentSubmission>>(
        `${API_BASE_URL}/assignments/${encodeURIComponent(assignmentId)}/submissions/${encodeURIComponent(submissionId)}/review`,
        request
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  listStudentAssignments(options: { batchId?: string; sessionId?: string; quiet?: boolean } = {}): Observable<StudentAssignmentListResponse> {
    const url = new URL(`${API_BASE_URL}/student/assignments`);
    if (options.batchId) url.searchParams.set('batchId', options.batchId);
    if (options.sessionId) url.searchParams.set('sessionId', options.sessionId);
    return this.http.get<StudentAssignmentListResponse | ApiEnvelope<StudentAssignmentListResponse>>(url.toString(), {context:new HttpContext().set(QUIET_ERROR,options.quiet ?? false)}).pipe(map((response) => this.unwrapResponse(response)));
  }

  getStudentAssignment(assignmentId: string, quiet = false): Observable<AssignmentDetailResponse> {
    return this.http
      .get<AssignmentDetailResponse | ApiEnvelope<AssignmentDetailResponse>>(`${API_BASE_URL}/student/assignments/${encodeURIComponent(assignmentId)}`, { context: new HttpContext().set(QUIET_ERROR, quiet) })
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  markAssignmentViewed(assignmentId: string): Observable<AssignmentSubmission> {
    return this.http
      .post<AssignmentSubmission | ApiEnvelope<AssignmentSubmission>>(`${API_BASE_URL}/student/assignments/${encodeURIComponent(assignmentId)}/viewed`, {})
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  submitAssignment(assignmentId: string, request: SubmitAssignmentRequest, files: File[] = []): Observable<AssignmentSubmission> {
    const form = new FormData();
    if (request.text) form.append('text', request.text);
    if (request.links?.length) form.append('linksJson', JSON.stringify(request.links));
    for (const file of files) {
      form.append('files', file);
    }
    return this.http
      .post<AssignmentSubmission | ApiEnvelope<AssignmentSubmission>>(
        `${API_BASE_URL}/student/assignments/${encodeURIComponent(assignmentId)}/submission`,
        form
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getPostClassChatHistory(
    sessionId: string,
    options: { batchId?: string; participantId?: string; before?: string; limit?: number }
  ): Observable<ChatHistoryResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/post-class-chat`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    if (options.participantId) url.searchParams.set('participantId', options.participantId);
    if (options.before) {
      url.searchParams.set('before', options.before);
    }
    if (options.limit) {
      url.searchParams.set('limit', String(options.limit));
    }
    return this.http.get<ChatHistoryResponse | ApiEnvelope<ChatHistoryResponse>>(url.toString()).pipe(map((response) => this.unwrapResponse(response)));
  }

  sendPostClassChat(sessionId: string, request: SendPostClassQuestionRequest): Observable<ClassSessionChatMessage> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/post-class-chat`);
    if (request.batchId) {
      url.searchParams.set('batchId', request.batchId);
    }
    return this.http
      .post<ClassSessionChatMessage | ApiEnvelope<ClassSessionChatMessage>>(url.toString(), request)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  startSession(sessionId: string, batchId: string): Observable<ClassroomPayload> {
    return this.http
      .post<ClassroomPayload | ApiEnvelope<ClassroomPayload>>(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/start`, { batchId })
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  endSession(sessionId: string): Observable<ClassroomPayload> {
    return this.http
      .post<ClassroomPayload | ApiEnvelope<ClassroomPayload>>(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/end`, {})
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  downloadAttendance(sessionId: string, batchId?: string): Observable<Blob> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/attendance.csv`);
    if (batchId) {
      url.searchParams.set('batchId', batchId);
    }
    return this.http.get(url.toString(), { responseType: 'blob' });
  }

  startRecording(sessionId: string): Observable<Recording> {
    return this.http
      .post<Recording | ApiEnvelope<Recording>>(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/recording/start`, {})
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  stopRecording(sessionId: string): Observable<Recording> {
    return this.http
      .post<Recording | ApiEnvelope<Recording>>(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/recording/stop`, {})
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  listRecordings(sessionId: string, batchId?: string): Observable<Recording[]> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/recordings`);
    if (batchId) {
      url.searchParams.set('batchId', batchId);
    }
    return this.http.get<Recording[] | ApiEnvelope<Recording[]>>(url.toString()).pipe(map((response) => this.unwrapResponse(response)));
  }

  downloadRecording(sessionId: string, recordingId: string, batchId?: string): Observable<Blob> {
    const url = new URL(
      `${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/recordings/${encodeURIComponent(recordingId)}/download`
    );
    if (batchId) {
      url.searchParams.set('batchId', batchId);
    }
    return this.http.get(url.toString(), { responseType: 'blob' });
  }

  joinSession(sessionId: string, batchId: string): Observable<ClassroomPayload> {
    return this.http
      .post<ClassroomPayload | ApiEnvelope<ClassroomPayload>>(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/join`, { batchId })
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getChatHistory(
    sessionId: string,
    options: { batchId?: string; participantId?: string; scope?: ChatMessageScope; before?: string; limit?: number } = {}
  ): Observable<ChatHistoryResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/chat`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    if (options.participantId) {
      if (options.participantId) url.searchParams.set('participantId', options.participantId);
    }
    if (options.scope) {
      url.searchParams.set('scope', options.scope);
    }
    if (options.before) {
      url.searchParams.set('before', options.before);
    }
    if (options.limit) {
      url.searchParams.set('limit', String(options.limit));
    }
    return this.http.get<ChatHistoryResponse | ApiEnvelope<ChatHistoryResponse>>(url.toString()).pipe(map((response) => this.unwrapResponse(response)));
  }

  uploadChatAttachments(sessionId: string, files: File[], options: { batchId?: string } = {}): Observable<ChatAttachment[]> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/chat/attachments`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file, file.name);
    }
    return this.http.post<ChatAttachment[] | ApiEnvelope<ChatAttachment[]>>(url.toString(), formData).pipe(map((response) => this.unwrapResponse(response)));
  }

  downloadChatAttachment(sessionId: string, attachmentId: string, options: { batchId?: string } = {}): Observable<Blob> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/chat/attachments/${encodeURIComponent(attachmentId)}`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http.get(url.toString(), { responseType: 'blob' });
  }

  listMaterials(sessionId: string, options: { batchId?: string } = {}): Observable<ClassSessionMaterial[]> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/materials`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http
      .get<ClassSessionMaterial[] | ApiEnvelope<ClassSessionMaterial[]>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  uploadMaterials(sessionId: string, files: File[], options: { batchId?: string } = {}): Observable<ClassSessionMaterial[]> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/materials/upload`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file, file.name);
    }
    return this.http
      .post<ClassSessionMaterial[] | ApiEnvelope<ClassSessionMaterial[]>>(url.toString(), formData)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  attachMaterialLink(sessionId: string, request: CreateClassSessionMaterialLinkRequest): Observable<ClassSessionMaterial> {
    return this.http
      .post<ClassSessionMaterial | ApiEnvelope<ClassSessionMaterial>>(
        `${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/materials/link`,
        request
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  shareMaterial(sessionId: string, materialId: string, options: { batchId?: string } = {}): Observable<ClassSessionMaterial> {
    return this.http
      .post<ClassSessionMaterial | ApiEnvelope<ClassSessionMaterial>>(
        `${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/materials/${encodeURIComponent(materialId)}/share`,
        options
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  unshareMaterial(sessionId: string, materialId: string, options: { batchId?: string } = {}): Observable<ClassSessionMaterial> {
    return this.http
      .post<ClassSessionMaterial | ApiEnvelope<ClassSessionMaterial>>(
        `${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/materials/${encodeURIComponent(materialId)}/unshare`,
        options
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  deleteMaterial(sessionId: string, materialId: string, options: { batchId?: string } = {}): Observable<void> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/materials/${encodeURIComponent(materialId)}`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http.delete<void | ApiEnvelope<void>>(url.toString()).pipe(map((response) => this.unwrapResponse(response)));
  }

  downloadMaterial(sessionId: string, materialId: string, options: { batchId?: string } = {}): Observable<Blob> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/materials/${encodeURIComponent(materialId)}/download`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http.get(url.toString(), { responseType: 'blob' });
  }

  private boardUrl(session: string, batch: string, action: string): URL {
    const url = new URL(API_BASE_URL + '/class-sessions/' + encodeURIComponent(session) + '/whiteboard/' + action);
    if (batch) url.searchParams.set('batchId', batch);
    return url;
  }

  private boardRead<T>(url: URL): Promise<T> {
    return firstValueFrom(this.http.get<T | ApiEnvelope<T>>(url.toString(), {
      context: new HttpContext().set(QUIET_ERROR, true)
    }).pipe(timeout(20000), map(response => this.unwrapResponse<T>(response))));
  }

  studio<T>(session: string, batch: string, path: string, method: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE' = 'GET', body?: unknown): Promise<T> {
    const url = this.boardUrl(session, batch, 'studio/' + path.split('?')[0]);
    if (path.includes('?')) new URLSearchParams(path.split('?')[1]).forEach((v,k) => url.searchParams.set(k,v));
    return firstValueFrom(this.http.request<T | ApiEnvelope<T>>(method, url.toString(), {
      body, context: new HttpContext().set(QUIET_ERROR, true)
    }).pipe(timeout(path === 'draft' ? 85000 : 20000), map(response => this.unwrapResponse<T>(response))));
  }

  practiceRoster(session: string, batch: string): Promise<PracticeBoardSummary[]> {
    return this.boardRead(this.boardUrl(session, batch, 'practice/roster'));
  }

  getPractice(session: string, batch: string, studentId?: string): Promise<PracticeBoardState | null> {
    const url = this.boardUrl(session, batch, 'practice');
    if (studentId) url.searchParams.set('studentId', studentId);
    return this.boardRead(url);
  }

  savePractice(session: string, batch: string, revision: number, snapshot: WhiteboardMemorySnapshot): Promise<PracticeBoardSummary> {
    const url = this.boardUrl(session, batch, 'practice');
    return firstValueFrom(this.http.put<PracticeBoardSummary | ApiEnvelope<PracticeBoardSummary>>(url.toString(), {
      revision, snapshot
    }, { context: new HttpContext().set(QUIET_ERROR, true) }).pipe(timeout(20000), map(response => this.unwrapResponse(response))));
  }

  boardReplay(session: string, batch: string, after?: number): Promise<BoardReplayBatch> {
    const url = this.boardUrl(session, batch, 'replay');
    if (after !== undefined) url.searchParams.set('after', String(after));
    return this.boardRead(url);
  }

  async convertDeck(session: string, batch: string, file: File): Promise<File> {
    const body = new FormData();
    body.append('files', file);
    try {
      const pdf = await firstValueFrom(this.http.post(this.boardUrl(session, batch, 'presentation').toString(), body, {
        responseType: 'blob', context: new HttpContext().set(QUIET_ERROR, true)
      }).pipe(timeout(70000)));
      return new File([pdf], file.name.replace(/\.pptx?$/i, '') + '.pdf', { type: 'application/pdf' });
    } catch (error) {
      const status = (error as { status?: number }).status;
      throw new Error(status === 400 || status === 413 ? 'Check the file and size, or try a smaller deck.' :
        'Slide conversion is unavailable. Try again or import a PDF.');
    }
  }

  getWhiteboardMemory(sessionId: string, options: { batchId?: string; live?: boolean } = {}): Observable<WhiteboardMemoryState | null> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    const snapshot = this.http.get<WhiteboardMemoryState | null | ApiEnvelope<WhiteboardMemoryState | null>>(
      url.toString(), { context: new HttpContext().set(QUIET_ERROR, options.live === true) }
    );
    // Retry only live reads. The session keeps incoming commands queued until this request settles.
    const request = options.live ? snapshot.pipe(
      timeout(30_000),
      retry({
        count: 2,
        delay: (error, attempt) => {
          const temporary = error instanceof TimeoutError ||
            (error instanceof HttpErrorResponse && [0, 408, 500, 502, 503, 504].includes(error.status));
          return temporary ? timer(500 * attempt) : throwError(() => error);
        }
      })
    ) : snapshot;
    return request.pipe(map(response => this.unwrapResponse(response)));
  }

  saveWhiteboardMemory(sessionId: string, request: SaveWhiteboardMemoryRequest): Observable<WhiteboardMemoryState> {
    return this.http
      .put<WhiteboardMemoryState | ApiEnvelope<WhiteboardMemoryState>>(
        `${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard`,
        request,
        { context: new HttpContext().set(QUIET_ERROR, request.reason === 'autosave') }
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  createWhiteboardCheckpoint(sessionId: string, request: CreateWhiteboardMemoryCheckpointRequest): Observable<WhiteboardMemoryVersion> {
    return this.http
      .post<WhiteboardMemoryVersion | ApiEnvelope<WhiteboardMemoryVersion>>(
        `${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard/checkpoints`,
        request
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  listWhiteboardVersions(sessionId: string, options: { batchId?: string } = {}): Observable<WhiteboardMemoryVersionListResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard/versions`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http
      .get<WhiteboardMemoryVersionListResponse | ApiEnvelope<WhiteboardMemoryVersionListResponse>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  restoreWhiteboardVersion(
    sessionId: string,
    versionId: string,
    request: RestoreWhiteboardMemoryVersionRequest
  ): Observable<WhiteboardMemoryState> {
    return this.http
      .post<WhiteboardMemoryState | ApiEnvelope<WhiteboardMemoryState>>(
        `${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard/versions/${encodeURIComponent(versionId)}/restore`,
        request
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  listPreviousWhiteboards(sessionId: string, options: { batchId?: string } = {}): Observable<PreviousWhiteboardMemoryListResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard/previous`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http
      .get<PreviousWhiteboardMemoryListResponse | ApiEnvelope<PreviousWhiteboardMemoryListResponse>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  restorePreviousWhiteboard(sessionId: string, request: RestorePreviousWhiteboardMemoryRequest): Observable<WhiteboardMemoryState> {
    return this.http
      .post<WhiteboardMemoryState | ApiEnvelope<WhiteboardMemoryState>>(
        `${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard/previous/restore`,
        request
      )
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  whiteboardParticipation(sessionId: string, batchId: string): Observable<WhiteboardParticipation> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard/participation`);
    url.searchParams.set('batchId', batchId);
    return this.http.get<WhiteboardParticipation | ApiEnvelope<WhiteboardParticipation>>(url.toString())
      .pipe(map(response => this.unwrapResponse(response)));
  }

  searchWhiteboardPages(sessionId: string, options: { batchId?: string; query?: string } = {}): Observable<WhiteboardMemoryPageSearchResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/whiteboard/pages/search`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    if (options.query) {
      url.searchParams.set('q', options.query);
    }
    return this.http
      .get<WhiteboardMemoryPageSearchResponse | ApiEnvelope<WhiteboardMemoryPageSearchResponse>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  getChatSummary(sessionId: string, options: { batchId?: string } = {}): Observable<ChatThreadSummaryResponse> {
    const url = new URL(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/chat/summary`);
    if (options.batchId) {
      url.searchParams.set('batchId', options.batchId);
    }
    return this.http
      .get<ChatThreadSummaryResponse | ApiEnvelope<ChatThreadSummaryResponse>>(url.toString())
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  markChatRead(
    sessionId: string,
    request: { batchId?: string; roomId: string; participantId?: string; scope?: ChatMessageScope; readAt?: string }
  ): Observable<ChatReadState> {
    return this.http
      .post<ChatReadState | ApiEnvelope<ChatReadState>>(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/chat/read`, request)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  private postPostClassArtifact<T>(sessionId: string, actionPath: string, request: PostClassArtifactPublishRequest): Observable<T> {
    return this.http
      .post<T | ApiEnvelope<T>>(`${API_BASE_URL}/class-sessions/${encodeURIComponent(sessionId)}/post-class-workspace/${actionPath}`, request)
      .pipe(map((response) => this.unwrapResponse(response)));
  }

  private appendQuery(url: URL, query: object): void {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const backendMessage = this.backendMessage(error.error);
      if (backendMessage) return backendMessage;
      if (error.status === 0) return 'Unable to reach the server. Please check your connection and try again.';
      if (error.status === 409) return 'This class session is not open for joining yet.';
      if (error.status === 403) return 'You are not allowed to access this class session.';
      if (error.status === 404) return 'Class session not found.';
    }
    return 'Unable to load the class session right now.';
  }

  private unwrapResponse<T>(response: T | ApiEnvelope<T>): T {
    if (response && typeof response === 'object' && 'data' in response) {
      const data = (response as ApiEnvelope<T>).data;
      if (data !== undefined) {
        return data;
      }
    }
    return response as T;
  }

  private backendMessage(error: unknown): string {
    if (!error || typeof error !== 'object') return '';
    const body = error as { message?: unknown; error?: unknown };
    if (typeof body.message === 'string') return body.message;
    if (Array.isArray(body.message)) return body.message.map((item) => this.backendMessage(item) || String(item)).filter(Boolean).join(' ');
    if (Array.isArray(body.error)) return body.error.map((item) => this.backendMessage(item) || String(item)).filter(Boolean).join(' ');
    return '';
  }
}
