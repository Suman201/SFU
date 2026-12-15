import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model } from 'mongoose';
import {
  BatchDocument,
  BatchMongoDocument,
  BatchScheduleDocument,
  BatchScheduleMongoDocument,
  ClassSessionDocument,
  ClassSessionMongoDocument,
  StudentEnrollmentDocument,
} from '../database/schemas';
import {
  classSessionChannelIds,
  effectiveClassTimes,
  type ClassSessionBatchLike,
  type ClassTime,
} from '../class-sessions/class-session-planner';
import {
  BookingCalendarLockDocument,
  LessonSlotDocument,
} from './booking.schema';

@Injectable()
export class BookingCalendarService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService,
    @InjectModel(BookingCalendarLockDocument.name)
    private readonly locks: Model<BookingCalendarLockDocument>,
    @InjectModel(LessonSlotDocument.name)
    private readonly slots: Model<LessonSlotDocument>,
    @InjectModel(BatchDocument.name)
    private readonly batches: Model<BatchMongoDocument>,
    @InjectModel(BatchScheduleDocument.name)
    private readonly schedules: Model<BatchScheduleMongoDocument>,
    @InjectModel(ClassSessionDocument.name)
    private readonly classes: Model<ClassSessionMongoDocument>,
    @InjectModel(StudentEnrollmentDocument.name)
    private readonly enrollments: Model<StudentEnrollmentDocument>,
  ) {}
  get enabled(): boolean {
    return (
      this.config.get<boolean>('BOOKINGS_ENABLED', false) ||
      Boolean(this.config.get<string>('STRIPE_SECRET_KEY'))
    );
  }
  async lockTeacher(teacherId: string, session?: ClientSession): Promise<void> {
    await this.locks
      .findOneAndUpdate(
        { _id: 'teacher:' + teacherId },
        { $inc: { revision: 1 } },
        { upsert: true, session },
      )
      .exec();
  }
  async lockStudent(studentId: string, session: ClientSession): Promise<void> {
    await this.locks
      .findOneAndUpdate(
        { _id: 'student:' + studentId },
        { $inc: { revision: 1 } },
        { upsert: true, session },
      )
      .exec();
  }
  async transaction<T>(
    handler: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    const session = await this.connection.startSession();
    try {
      let result: T | undefined;
      await session.withTransaction(
        async () => {
          result = await handler(session);
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
      return result as T;
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new ConflictException(
          'Availability changed while the reservation was being updated. Try again.',
        );
      throw error;
    } finally {
      await session.endSession();
    }
  }
  async withTeacherLock<T>(
    teacherId: string,
    handler: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    return this.transaction(async (session) => {
      await this.lockTeacher(teacherId, session);
      return handler(session);
    });
  }
  async assertFree(
    teacherId: string,
    start: Date,
    end: Date,
    session?: ClientSession,
    ignoreSlotId?: string,
    ignoreSessionId?: string,
  ): Promise<void> {
    const clash = await this.slots
      .exists({
        teacherId,
        status: { $in: ['open', 'held', 'booked'] },
        startsAt: { $lt: end },
        endsAt: { $gt: start },
        ...(ignoreSlotId ? { _id: { $ne: ignoreSlotId } } : {}),
      })
      .session(session ?? null);
    if (clash)
      throw new ConflictException(
        'This time is already published or reserved.',
      );
    const batches = await this.batches
      .find({
        teacherId,
        status: 'ACTIVE',
        deletedAt: { $exists: false },
      })
      .session(session ?? null);
    await this.assertBatchesFree(batches, start, end, session, ignoreSessionId);
  }
  async assertStudentFree(
    studentId: string,
    start: Date,
    end: Date,
    session: ClientSession,
  ): Promise<void> {
    const enrollments = await this.enrollments
      .find({ studentId, status: 'active', deletedAt: { $exists: false } })
      .session(session);
    const batches = await this.batches
      .find({
        _id: { $in: enrollments.map((e) => e.batchId) },
        status: 'ACTIVE',
        deletedAt: { $exists: false },
      })
      .session(session);
    await this.assertBatchesFree(batches, start, end, session);
  }
  private async effectiveTimes(batches: BatchMongoDocument[], session?: ClientSession): Promise<ClassTime[]> {
    if (!batches.length) return [];
    const ids = batches.map(b => b.id);
    const schedules = await this.schedules.find({ batchId: { $in: ids } }).session(session ?? null);
    const persisted = await this.classes.find({ batchId: { $in: ids } })
      .select('batchId scheduledAt durationMinutes status').session(session ?? null);
    const byBatch = <T extends { batchId: string }>(rows: T[]) => {
      const result = new Map<string, T[]>();
      for (const row of rows) {
        const entries = result.get(row.batchId) ?? [];
        entries.push(row);
        result.set(row.batchId, entries);
      }
      return result;
    };
    const weekly = byBatch(schedules);
    const overrides = byBatch(persisted);
    return batches.flatMap(batch => effectiveClassTimes(batch, weekly.get(batch.id) ?? [], overrides.get(batch.id) ?? []));
  }

  private async assertBatchesFree(
    batches: BatchMongoDocument[],
    start: Date,
    end: Date,
    session?: ClientSession,
    ignoreSessionId?: string,
  ): Promise<void> {
    const times = await this.effectiveTimes(batches, session);
    if (times.some(item => item.id !== ignoreSessionId && item.scheduledAt < end &&
        +item.scheduledAt + item.durationMinutes * 60_000 > +start))
      throw new ConflictException('This time overlaps an existing class.');
  }

  async assertBatchCompatible(
    teacherId: string,
    batch: ClassSessionBatchLike,
    schedules: BatchScheduleMongoDocument[],
    session?: ClientSession,
    replacingSchedule = false,
  ): Promise<void> {
    await this.lockTeacher(teacherId, session);
    const existing = batch.id ? await this.classes.find({ batchId: batch.id })
      .select('scheduledAt durationMinutes status individualScheduleOverride').session(session ?? null) : [];
    const now = new Date();
    const upcoming = effectiveClassTimes({ ...batch, id: batch.id ?? 'new-batch' }, schedules, existing, replacingSchedule)
      .filter(item => item.scheduledAt > now);
    if (!upcoming.length) return;

    const end = (item: ClassTime) => +item.scheduledAt + item.durationMinutes * 60_000;
    for (let i = 1; i < upcoming.length; i++) {
      if (+upcoming[i]!.scheduledAt < end(upcoming[i - 1]!))
        throw new ConflictException('This schedule overlaps a lesson in the same class.');
    }
    // Fetch reserved intervals once, even for a full year of weekly lessons.
    const slots = await this.slots.find({
      teacherId, status: { $in: ['open', 'held', 'booked'] },
      startsAt: { $lt: new Date(end(upcoming[upcoming.length - 1]!)) },
      endsAt: { $gt: upcoming[0]!.scheduledAt },
    }).select('startsAt endsAt').session(session ?? null);
    const peers = await this.batches.find({
      teacherId, status: 'ACTIVE', deletedAt: { $exists: false },
      ...(batch.id ? { _id: { $ne: batch.id } } : {}),
    }).select('name startDate endDate scheduleTimezone').session(session ?? null);
    const classes = await this.effectiveTimes(peers, session);
    const busy = [
      ...slots.map(slot => ({ start: +slot.startsAt, end: +slot.endsAt })),
      ...classes.map(item => ({ start: +item.scheduledAt, end: end(item) })),
    ].sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const lesson of upcoming) {
      while (cursor < busy.length && busy[cursor]!.end <= +lesson.scheduledAt) cursor++;
      if (cursor < busy.length && busy[cursor]!.start < end(lesson))
        throw new ConflictException('This schedule overlaps an existing class or published lesson availability.');
    }
  }
  channelIds(sessionId: string) {
    return classSessionChannelIds(sessionId);
  }
}
