import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ClientSession } from 'mongoose';
import { BookingCalendarService } from '../bookings/booking-calendar.service';
import { CalendarClass, utcInstantsForLocal } from '@native-sfu/contracts';
import { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import {
  BatchDocument,
  BatchMongoDocument,
  BatchScheduleDocument,
  BatchScheduleMongoDocument,
  ClassSessionDocument,
  ClassSessionMongoDocument,
  StudentEnrollmentDocument,
  StudentEnrollmentMongoDocument,
  UserDocument,
  UserMongoDocument,
} from '../database/schemas';
import {
  classSessionChannelIds,
  planClassSessions,
} from '../class-sessions/class-session-planner';
import { CalendarChangeDto } from './calendar.dto';
import { scheduleEvent } from './schedule-event';
@Injectable()
export class CalendarService {
  constructor(
    @InjectModel(BatchDocument.name)
    readonly batches: Model<BatchMongoDocument>,
    @InjectModel(BatchScheduleDocument.name)
    readonly schedules: Model<BatchScheduleMongoDocument>,
    @InjectModel(ClassSessionDocument.name)
    readonly sessions: Model<ClassSessionMongoDocument>,
    @InjectModel(StudentEnrollmentDocument.name)
    readonly enrollments: Model<StudentEnrollmentMongoDocument>,
    @InjectModel(UserDocument.name) readonly users: Model<UserMongoDocument>,
    @Optional() private readonly bookingCalendar?: BookingCalendarService,
  ) {}
  async list(
    user: AuthenticatedUser,
    from: string,
    to: string,
  ): Promise<CalendarClass[]> {
    const start = Date.parse(from),
      end = Date.parse(to);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end <= start ||
      end - start > 63 * 86400000
    )
      throw new BadRequestException('Choose a date range of up to 63 days.');
    const filter: Record<string, unknown> = { deletedAt: { $exists: false } };
    if (user.roles.includes('TEACHER')) filter.teacherId = user.sub;
    else {
      const enrolled = await this.enrollments
        .find({
          studentId: user.sub,
          status: 'active',
          deletedAt: { $exists: false },
        })
        .select('batchId');
      filter._id = { $in: enrolled.map((e) => e.batchId) };
    }
    const batches = await this.batches.find(filter);
    return (await this.classesForBatches(batches))
      .filter(
        (c) =>
          Date.parse(c.scheduledAt) >= start && Date.parse(c.scheduledAt) < end,
      )
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  }
  async classesForBatches(
    batches: BatchMongoDocument[],
  ): Promise<CalendarClass[]> {
    if (!batches.length) return [];
    const ids = batches.map((b) => b.id);
    const [schedules, persisted, teachers] = await Promise.all([
      this.schedules.find({ batchId: { $in: ids } }),
      this.sessions.find({ batchId: { $in: ids } }),
      this.users
        .find({ _id: { $in: batches.map((b) => b.teacherId) } })
        .select('displayName name'),
    ]);
    const groupByBatch = <T extends { batchId: string }>(items: T[]) => {
      const map = new Map<string, T[]>();
      for (const item of items) {
        const group = map.get(item.batchId) ?? [];
        group.push(item);
        map.set(item.batchId, group);
      }
      return map;
    };
    const weekly = groupByBatch(schedules);
    const overrides = groupByBatch(persisted);
    const names = new Map(teachers.map(teacher => [teacher.id, teacher.displayName]));
    return batches.flatMap((batch) => {
      const plan = new Map(
        planClassSessions(
          batch,
          weekly.get(batch.id) ?? [],
        ).map((p) => [
          p.id,
          {
            ...p,
            scheduledAt: p.scheduledAt.toISOString(),
            status: 'scheduled' as CalendarClass['status'],
            scheduleTimezone:
              batch.scheduleTimezone ??
              process.env.LEGACY_SCHEDULE_TIMEZONE ??
              'UTC',
            batchName: batch.name,
            teacherName:
              names.get(batch.teacherId) ??
              'Teacher',
          } as CalendarClass,
        ]),
      );
      for (const session of overrides.get(batch.id) ?? [])
        plan.set(session.id, {
          id: session.id,
          batchId: batch.id,
          batchName: batch.name,
          teacherName:
            names.get(batch.teacherId) ??
            'Teacher',
          title: session.title,
          scheduledAt: session.scheduledAt.toISOString(),
          durationMinutes: session.durationMinutes,
          status: session.status,
          scheduleTimezone:
            batch.scheduleTimezone ??
            process.env.LEGACY_SCHEDULE_TIMEZONE ??
            'UTC',
          originalScheduledAt: session.originalScheduledAt?.toISOString(),
          rescheduledAt: session.rescheduledAt?.toISOString(),
          reason: session.scheduleEvents?.at(-1)?.reason,
        });
      return [...plan.values()].map((item) =>
        batch.status !== 'ACTIVE' && item.status === 'scheduled'
          ? { ...item, status: 'cancelled' as const }
          : item,
      );
    });
  }
  async change(user: AuthenticatedUser, batchId: string, sessionId: string, request: CalendarChangeDto) {
    if (this.bookingCalendar) {
      try {
        return await this.bookingCalendar.withTeacherLock(user.sub, session => this.changeLocked(user, batchId, sessionId, request, session));
      } catch (error) {
        // Only non-booking development installations support standalone MongoDB.
        if (this.bookingCalendar.enabled || (error as { code?: number }).code !== 20) throw error;
      }
    }
    return this.changeLocked(user, batchId, sessionId, request);
  }
  private async changeLocked(
    user: AuthenticatedUser,
    batchId: string,
    sessionId: string,
    request: CalendarChangeDto,
    transaction?: ClientSession,
  ) {
    const batch = await this.batches.findOne({
      _id: batchId,
      teacherId: user.sub,
      deletedAt: { $exists: false },
      status: 'ACTIVE',
    });
    if (!batch || !user.roles.includes('TEACHER'))
      throw new ForbiddenException(
        'Only the batch teacher can change this class.',
      );
    if (batch.isPrivateBooking) throw new ConflictException('Cancel booked lessons through Bookings so payment and refund records stay consistent.');
    const classes = await this.classesForBatches([batch]);
    const item = classes.find((c) => c.id === sessionId);
    if (!item) throw new NotFoundException('Class not found.');
    if (
      item.status !== 'scheduled' ||
      Date.parse(item.scheduledAt) <= Date.now()
    )
      throw new ConflictException(
        'Only upcoming scheduled classes can be changed.',
      );
    if (
      item.scheduledAt !== new Date(request.expectedScheduledAt).toISOString()
    )
      throw new ConflictException(
        'This class has changed. Refresh the calendar.',
      );
    let scheduledAt = new Date(item.scheduledAt);
    if (request.action === 'reschedule') {
      const choices = utcInstantsForLocal(
        request.localTime ?? '',
        request.timeZone ?? '',
      );
      if (!choices.length)
        throw new BadRequestException(
          'This local time does not exist. Choose another time.',
        );
      if (choices.length > 1 && !request.chosenInstant)
        throw new BadRequestException(
          'This clock time occurs twice. Choose the intended UTC offset.',
        );
      const selected = request.chosenInstant
        ? new Date(request.chosenInstant).toISOString()
        : choices[0]!;
      if (!choices.includes(selected))
        throw new BadRequestException(
          'The chosen time does not match the timezone.',
        );
      scheduledAt = new Date(selected);
      if (scheduledAt.getTime() < Date.now() + 60000)
        throw new BadRequestException('Choose a future class time.');
      await this.bookingCalendar?.assertFree(user.sub, scheduledAt, new Date(scheduledAt.getTime() + item.durationMinutes * 60000), transaction, undefined, sessionId);
      if (!this.bookingCalendar) {
        const peers = await this.batches.find({
          teacherId: user.sub,
          status: 'ACTIVE',
          deletedAt: { $exists: false },
        });
        const overlap = (await this.classesForBatches(peers)).find(
          (c) =>
            c.id !== sessionId &&
            ['scheduled', 'live'].includes(c.status) &&
            Date.parse(c.scheduledAt) <
              scheduledAt.getTime() + item.durationMinutes * 60000 &&
            Date.parse(c.scheduledAt) + c.durationMinutes * 60000 >
              scheduledAt.getTime(),
        );
        if (overlap)
          throw new ConflictException(
            `This time overlaps ${overlap.batchName}. Choose another time.`,
          );
      }
      if (scheduledAt.toISOString() === item.scheduledAt) return item;
    }
    if (request.action === 'cancel' && !classes.some(c =>
      c.id !== sessionId && c.status === 'scheduled' && Date.parse(c.scheduledAt) > Date.now()
    )) {
      // Serialize the final cancellation with direct enrollment, which uses the batch lock.
      const available = await this.batches.updateOne({
        _id: batchId, status: 'ACTIVE',
        $or: [{ enrollmentLockUntil: { $exists: false } }, { enrollmentLockUntil: { $lt: new Date() } }],
      }, { $currentDate: { updatedAt: true } }, { session: transaction, timestamps: false });
      if (!available.matchedCount) throw new ConflictException('Enrollment is being updated. Try again shortly.');
      const purchased = await this.enrollments.exists({
        batchId, status: 'active', deletedAt: { $exists: false },
        $or: [{ paymentOrderId: { $type: 'string' } }, { paymentId: { $type: 'string' } }],
      }).session(transaction ?? null);
      if (purchased) throw new ConflictException('Reschedule the last lesson or resolve paid enrollments before cancelling it.');
    }
    const schedules = await this.schedules.find({ batchId });
    const planned = planClassSessions(batch, schedules).find(
      (p) => p.id === sessionId,
    );
    if (planned)
      await this.sessions.updateOne(
        { _id: sessionId },
        {
          $setOnInsert: {
            ...planned,
            _id: sessionId,
            teacherId: user.sub,
            status: 'scheduled',
            ...classSessionChannelIds(sessionId),
          },
        },
        { upsert: true, session: transaction },
      );
    const kind = request.action === 'cancel' ? 'cancelled' : 'rescheduled';
    const changed = await this.sessions.findOneAndUpdate(
      {
        _id: sessionId,
        batchId,
        status: 'scheduled',
        scheduledAt: new Date(item.scheduledAt),
      },
      {
        $set:
          request.action === 'cancel'
            ? {
                individualScheduleOverride: true,
                status: 'cancelled',
                cancelledAt: new Date(),
              }
            : {
                individualScheduleOverride: true,
                scheduledAt,
                originalScheduledAt: item.originalScheduledAt
                  ? new Date(item.originalScheduledAt)
                  : new Date(item.scheduledAt),
                rescheduledAt: new Date(),
              },
        $push: {
          scheduleEvents: scheduleEvent(kind, {
            oldScheduledAt: new Date(item.scheduledAt),
            scheduledAt,
            reason: request.reason?.trim(),
          }),
        },
      },
      { new: true, session: transaction },
    );
    if (!changed)
      throw new ConflictException(
        'This class has changed. Refresh the calendar.',
      );
    return {
      id: changed.id,
      status: changed.status,
      scheduledAt: changed.scheduledAt.toISOString(),
    };
  }
}
