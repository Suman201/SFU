import type { ClassSessionLifecycleEvent, LiveClassSettings } from '@native-sfu/contracts';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { ClassSessionActivityService } from '../class-session-activity/class-session-activity.service';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import type { BatchMongoDocument, ClassSessionMongoDocument } from '../database/schemas';
import type { MetricsService } from '../metrics/metrics.service';
import type { RecordingsService } from '../recordings/recordings.service';
import type { RoomsService } from '../rooms/rooms.service';
import type { ClassroomPayload } from './class-sessions.service';

// The caller owns authorization and the conditional database transition.
// Only its winner should publish the lifecycle change.
export class SessionLifecycle {
  constructor(
    private readonly rooms: RoomsService,
    private readonly recordings: RecordingsService,
    private readonly auditLogs?: AuditLogsService,
    private readonly activity?: ClassSessionActivityService,
    private readonly metrics?: MetricsService
  ) {}

  async finish(sessionId: string, updated: ClassSessionMongoDocument, user: AuthenticatedUser): Promise<void> {
    await this.recordings
      .stopActiveClassSessionRecording({
        sessionId,
        actorUserId: user.sub,
        actorLabel: user.email,
        reason: 'session_ended'
      })
      .catch(() => undefined);
    await this.closeCompletedSessionRoom(updated, user);
  }

  async closeCompletedSessionRoom(session: ClassSessionMongoDocument, user: AuthenticatedUser): Promise<void> {
    if (!session.roomId) {
      return;
    }
    await this.rooms
      .closeClassSessionRoom({
        roomId: session.roomId,
        actorUserId: user.sub,
        actorLabel: user.email
      })
      .catch(() => undefined);
  }

  async startAutoRecordingIfEnabled(
    session: ClassSessionMongoDocument,
    batch: BatchMongoDocument,
    user: AuthenticatedUser,
    liveSettings: LiveClassSettings
  ): Promise<void> {
    if (!liveSettings.recording.recordingEnabled || !liveSettings.recording.autoRecordOnStart) {
      return;
    }
    await this.recordings
      .startClassSessionRecording({
        session,
        batch,
        actor: user,
        retentionDays: liveSettings.recordingRetention.recordingRetentionDays
      })
      .catch(() => undefined);
  }

  async publish(phase: 'started' | 'ended', payload: ClassroomPayload, user: AuthenticatedUser): Promise<void> {
    const started = phase === 'started';
    const summary = `${started ? 'Started' : 'Ended'} class session ${payload.title}`;
    const transition = started
      ? { status: payload.status, startedAt: payload.startedAt }
      : { status: payload.status, completedAt: payload.completedAt };
    this.rooms.emitClassSessionLifecycleEvent(`session:${phase}`, this.toLifecyclePayload(payload));
    await this.auditLogs?.record({
      actor: user,
      action: started ? 'class_sessions.start' : 'class_sessions.end',
      resourceType: 'class_session',
      resourceId: payload.sessionId,
      resourceLabel: payload.title,
      metadata: { summary, batchId: payload.batchId, roomId: payload.roomId },
      after: transition
    });
    await this.activity?.record({
      sessionId: payload.sessionId,
      batchId: payload.batchId,
      roomId: payload.roomId,
      eventType: `session.${phase}`,
      category: 'lifecycle',
      summary,
      actor: { id: user.sub, email: user.email, roles: user.roles },
      visibility: 'student_safe',
      metadata: transition
    });
    this.metrics?.classSessionLifecycleTransitions.labels(phase, payload.status).inc();
  }

  private toLifecyclePayload(payload: ClassroomPayload): ClassSessionLifecycleEvent {
    if (payload.status !== 'live' && payload.status !== 'completed') {
      throw new Error(`Unsupported class session lifecycle status: ${payload.status}`);
    }
    return {
      sessionId: payload.sessionId,
      batchId: payload.batchId,
      roomId: payload.roomId,
      status: payload.status,
      ...(payload.startedAt ? { startedAt: payload.startedAt } : {}),
      ...(payload.completedAt ? { completedAt: payload.completedAt } : {})
    };
  }
}
