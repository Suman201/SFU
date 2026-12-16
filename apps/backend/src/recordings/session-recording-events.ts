import type { ClassSessionRecordingEvent, Recording } from '@native-sfu/contracts';
import type { ClassSessionActivityService } from '../class-session-activity/class-session-activity.service';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import type { BatchMongoDocument, ClassSessionMongoDocument, RecordingMongoDocument } from '../database/schemas';
import type { PlatformEventsService } from '../events/platform-events.service';
import type { MetricsService } from '../metrics/metrics.service';

type ClassSessionRecordingEventName = 'recording:started' | 'recording:updated' | 'recording:stopped' | 'recording:failed';
export type RecordingEventListener = (event: ClassSessionRecordingEventName, payload: ClassSessionRecordingEvent) => void;

export class SessionRecordingEvents {
  private readonly listeners = new Set<RecordingEventListener>();

  constructor(
    private readonly platformEvents: PlatformEventsService,
    private readonly toRecording: (doc: RecordingMongoDocument) => Recording,
    private readonly activity?: ClassSessionActivityService,
    private readonly metrics?: MetricsService
  ) {}

  subscribe(listener: RecordingEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: ClassSessionRecordingEventName, doc: RecordingMongoDocument, reason?: string): void {
    if (!doc.sessionId || !doc.batchId) {
      return;
    }
    const payload: ClassSessionRecordingEvent = {
      recording: this.toRecording(doc),
      sessionId: doc.sessionId,
      batchId: doc.batchId,
      roomId: doc.roomId,
      status: doc.status,
      ...(reason ? { reason } : {})
    };
    this.metrics?.classSessionRecordingEvents.labels(event.replace('recording:', ''), doc.status).inc();
    for (const listener of this.listeners) {
      listener(event, payload);
    }
  }

  async append(
    type: 'recording.started' | 'recording.stopped' | 'recording.failed',
    doc: RecordingMongoDocument,
    batch: BatchMongoDocument,
    actor: AuthenticatedUser,
    reason?: string
  ): Promise<void> {
    await this.platformEvents.appendEvent({
      type,
      roomId: doc.roomId,
      actor: {
        type: 'operator',
        userId: actor.sub,
        label: actor.email
      },
      payload: {
        room: {
          roomId: doc.roomId
        },
        recordingId: doc.recordingId,
        participantId: doc.participantId,
        scope: doc.scope,
        status: doc.status,
        path: doc.path,
        downloadUrl: doc.downloadUrl,
        ...(reason ? { reason } : {}),
        batchId: batch.id,
        sessionId: doc.sessionId
      }
    });
  }

  async recordActivity(
    eventType: 'recording.started' | 'recording.stopped' | 'recording.failed',
    doc: RecordingMongoDocument,
    session: ClassSessionMongoDocument,
    batch: BatchMongoDocument,
    actor: AuthenticatedUser,
    reason?: string
  ): Promise<void> {
    await this.activity?.record({
      sessionId: session.id,
      batchId: batch.id,
      roomId: doc.roomId,
      eventType,
      category: 'recording',
      summary:
        eventType === 'recording.started'
          ? `Started recording for ${session.title}`
          : eventType === 'recording.stopped'
            ? `Stopped recording for ${session.title}`
            : `Recording failed for ${session.title}`,
      actor: { id: actor.sub, email: actor.email, roles: actor.roles },
      target: { id: doc.recordingId, type: 'recording' },
      source: { collection: 'recordings', id: doc.recordingId },
      visibility: 'student_safe',
      metadata: {
        status: doc.status,
        scope: doc.scope,
        ...(doc.durationSeconds ? { durationSeconds: doc.durationSeconds } : {}),
        ...(reason ? { reason } : {})
      }
    });
  }
}
