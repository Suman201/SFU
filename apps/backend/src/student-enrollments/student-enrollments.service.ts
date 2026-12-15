import { PaymentDocument, type PaymentMongo } from '../payments/payment.schemas';
import { batchMoneyFields } from '../teacher-batches/batch-money';
import { effectiveClassTimes, planClassSessions } from '../class-sessions/class-session-planner';
import { randomUUID } from 'node:crypto';
import { scheduleEvent } from '../scheduling/schedule-event';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import type {
  AdminCreateEnrollmentRequest,
  AdminEnrollmentDetail,
  AdminEnrollmentListQuery,
  AdminEnrollmentListResponse,
  AdminEnrollmentListItem,
  AdminEnrollmentSummary,
  AdminUpdateEnrollmentRequest
} from '@native-sfu/contracts';
import { ClientSession, Model } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import {
  BatchDocument,
  BatchMongoDocument,
  BatchScheduleDocument,
  BatchScheduleMongoDocument,
  ClassSessionDocument,
  ClassSessionMongoDocument,
  STUDENT_ENROLLMENT_STATUSES,
  StudentEnrollmentDocument,
  StudentEnrollmentMongoDocument,
  StudentEnrollmentStatus,
  UserDocument,
  UserMongoDocument
} from '../database/schemas';

export interface StudentEnrollmentRosterItem {
  id: string;
  enrollmentId: string;
  userId: string;
  displayName: string;
  email: string;
  status: StudentEnrollmentStatus;
  joinedAt: string;
}

export interface StudentEnrolledBatch {
  id: string;
  title: string;
  subject: string;
  teacherId: string;
  teacherName: string;
  teacherTitle: string;
  schedule: string;
  durationMinutes: number;
  totalWeeks: number;
  enrolledCount: number;
  placesAvailable?: number;
  capacity: number;
  feeAmount: number;
  paymentOrderId?: string;
  feeMinor?: number;
  feeCurrency?: import("@native-sfu/contracts").CurrencyCode;
  /** Price in integer minor units of `currency`. */
  priceMinor?: number;
  currency?: string;
  /** True when online payment is required before access is granted. */
  paymentRequired: boolean;
  startsAt: string;
  level?: string;
  enrollmentStatus?: StudentEnrollmentStatus;
}

export type PaidEnrollmentResult =
  | { ok: true; enrollmentId: string }
  | { ok: false; reason: 'full' | 'closed' | 'already_enrolled' | 'not_student' | 'busy' };

export interface EnrollStudentInput {
  studentId: string;
  batchId: string;
  status?: StudentEnrollmentStatus;
  actorUserId?: string;
}

const ACTIVE_ACCESS_FILTER = {
  status: 'active',
  deletedAt: { $exists: false }
} as const;

const HISTORICAL_CLASS_ACCESS_STATUSES: StudentEnrollmentStatus[] = ['active', 'completed'];
const ADMIN_ENROLLMENT_STATUSES = new Set<StudentEnrollmentStatus>(['active', 'pending', 'completed', 'cancelled', 'suspended']);
const ADMIN_RECENT_ENROLLMENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class StudentEnrollmentsService {
  constructor(
    @InjectModel(StudentEnrollmentDocument.name) private readonly enrollments: Model<StudentEnrollmentMongoDocument>,
    @InjectModel(BatchDocument.name) private readonly batches: Model<BatchMongoDocument>,
    @InjectModel(BatchScheduleDocument.name) private readonly schedules: Model<BatchScheduleMongoDocument>,
    @InjectModel(UserDocument.name) private readonly users: Model<UserMongoDocument>,
    @InjectModel(ClassSessionDocument.name) private readonly classes: Model<ClassSessionMongoDocument>,
    @Optional() private readonly auditLogs?: AuditLogsService,
    @Optional() private readonly config?: ConfigService,
    @Optional() @InjectModel(PaymentDocument.name) private readonly paymentCheckouts?: Model<PaymentMongo>
  ) {}

  /** Paid batches need a verified payment before access when online payments are enabled. */
  requiresPayment(batch: Pick<BatchMongoDocument, 'feeAmount' | 'feeMinor' | 'isPrivateBooking'>): boolean {
    return !batch.isPrivateBooking && Boolean(this.config?.get<boolean>('payments.enabled', false)) && ((batch.feeMinor ?? 0) > 0 || (batch.feeAmount ?? 0) > 0);
  }

  /** Persisted cancellations and reschedules override the generated timetable. */
  async nextClassAt(batch: BatchMongoDocument, session?: ClientSession): Promise<Date | undefined> {
    const schedules = await this.schedules.find({ batchId: batch.id }).session(session ?? null).exec();
    const overrides = await this.classes.find({ batchId: batch.id })
      .select('_id scheduledAt durationMinutes status').session(session ?? null).exec();
    const now = new Date();
    return effectiveClassTimes(batch, schedules, overrides)
      .find(item => item.status === 'scheduled' && item.scheduledAt > now)?.scheduledAt;
  }

  /** One set of queries per group of batches, including one-off schedule changes and both checkout paths. */
  async classInventory(batches: BatchMongoDocument[]) {
    const inventory = new Map<string, {
      schedules: BatchScheduleMongoDocument[];
      enrolledCount: number;
      placesAvailable: number;
      times: Date[];
    }>();
    if (!batches.length) return inventory;
    const ids = batches.map(batch => batch.id);
    const now = new Date();
    const [schedules, counts, holds, sessions] = await Promise.all([
      this.scheduleMap(ids),
      this.activeCountByBatchIds(ids),
      this.paymentCheckouts?.aggregate<{ _id: string; count: number }>([
        { $match: { batchId: { $in: ids }, status: 'pending', seatHoldUntil: { $gt: now } } },
        { $group: { _id: '$batchId', count: { $sum: 1 } } },
      ]).exec() ?? [],
      this.classes.find({ batchId: { $in: ids } }).select('batchId scheduledAt durationMinutes status').lean().exec(),
    ]);
    const direct = new Map(holds.map(row => [row._id, row.count]));
    const overrides = new Map<string, typeof sessions>();
    for (const session of sessions) {
      const rows = overrides.get(session.batchId) ?? [];
      rows.push(session);
      overrides.set(session.batchId, rows);
    }
    for (const batch of batches) {
      const weekly = schedules.get(batch.id) ?? [];
      const enrolledCount = counts.get(batch.id) ?? 0;
      const placesAvailable = Math.max(0, batch.maxCapacity - enrolledCount -
        (batch.paymentReservedCount ?? 0) - (direct.get(batch.id) ?? 0));
      const times = effectiveClassTimes(batch, weekly, overrides.get(batch.id) ?? [])
        .filter(item => item.status === 'scheduled' && item.scheduledAt > now)
        .map(item => item.scheduledAt);
      inventory.set(batch.id, { schedules: weekly, enrolledCount, placesAvailable, times });
    }
    return inventory;
  }

  async hasDirectCheckout(batchId: string, studentId: string, session: ClientSession): Promise<boolean> {
    if (!this.paymentCheckouts) return false;
    return Boolean(await this.paymentCheckouts.exists({
      batchId, studentId,
      $or: [
        { status: 'pending', seatHoldUntil: { $gt: new Date() } },
        { status: { $in: ['succeeded', 'partially_refunded'] }, enrollmentState: { $in: ['pending', 'granted'] } },
      ],
    }).session(session));
  }

  async countPaymentCheckoutHolds(batchId: string, session?: ClientSession): Promise<number> {
    if (!this.paymentCheckouts) return 0;
    const query = this.paymentCheckouts.countDocuments({ batchId, status: 'pending', seatHoldUntil: { $gt: new Date() } });
    if (session) query.session(session);
    return query.exec();
  }

  /**
   * Grants access for a verified payment. Idempotent: a repeated call for the
   * same payment returns the enrollment it already created.
   */
  async enrollPaidStudent(input: { studentId: string; batchId: string; paymentId: string }): Promise<PaidEnrollmentResult> {
    const existing = await this.enrollments.findOne({ studentId: input.studentId, batchId: input.batchId, ...ACTIVE_ACCESS_FILTER }).exec();
    if (existing) {
      return existing.paymentId === input.paymentId ? { ok: true, enrollmentId: existing.id } : { ok: false, reason: 'already_enrolled' };
    }
    const [batch, student] = await Promise.all([
      this.batches.findOne({ _id: input.batchId, deletedAt: { $exists: false } }).exec(),
      this.users.findOne({ _id: input.studentId, deletedAt: { $exists: false } }).exec()
    ]);
    if (!student || !student.roles.includes('STUDENT')) return { ok: false, reason: 'not_student' };
    if (!batch || batch.isPrivateBooking || batch.status !== 'ACTIVE' || (batch.endDate && batch.endDate < new Date())) return { ok: false, reason: 'closed' };
    const token = randomUUID();
    const locked = await this.batches.findOneAndUpdate(
      { _id: batch.id, $or: [{ enrollmentLockUntil: { $exists: false } }, { enrollmentLockUntil: { $lt: new Date() } }] },
      { $set: { enrollmentLockToken: token, enrollmentLockUntil: new Date(Date.now() + 120000) } },
      { new: true, timestamps: false }
    ).exec();
    if (!locked) return { ok: false, reason: 'busy' };
    try {
      if (locked.status !== 'ACTIVE' || locked.deletedAt || locked.isPrivateBooking || locked.endDate <= new Date() ||
          !(await this.nextClassAt(locked))) return { ok: false, reason: 'closed' };
      // This captured payment no longer holds a pending seat; preserve all other checkout reservations.
      if ((await this.countActiveByBatch(batch.id)) + (locked.paymentReservedCount ?? 0) + (await this.countPaymentCheckoutHolds(batch.id)) >= locked.maxCapacity) return { ok: false, reason: 'full' };
      try {
        const created = await this.createEnrollment(
          { studentId: student.id, batchId: batch.id, status: 'active', actorUserId: student.id },
          locked,
          student,
          'active',
          input.paymentId
        );
        return { ok: true, enrollmentId: String(created.id) };
      } catch (error) {
        if (error instanceof ConflictException) {
          const raced = await this.enrollments.findOne({ studentId: input.studentId, batchId: input.batchId, ...ACTIVE_ACCESS_FILTER }).exec();
          return raced?.paymentId === input.paymentId ? { ok: true, enrollmentId: raced.id } : { ok: false, reason: 'already_enrolled' };
        }
        throw error;
      }
    } finally {
      await this.batches.updateOne({ _id: batch.id, enrollmentLockToken: token }, { $unset: { enrollmentLockToken: '', enrollmentLockUntil: '' } }, { timestamps: false });
    }
  }

  /** Removes access that was bought with a payment that has been fully refunded or charged back. */
  async revokePaidEnrollment(enrollmentId: string, paymentId: string): Promise<void> {
    const enrollment = await this.enrollments.findOne({ _id: enrollmentId, paymentId, ...ACTIVE_ACCESS_FILTER }).exec();
    if (!enrollment) return;
    await this.transitionEnrollment(enrollment.id, 'cancelled', `payment:${paymentId}`);
  }

  async listAdminEnrollments(query: AdminEnrollmentListQuery, user: AuthenticatedUser): Promise<AdminEnrollmentListResponse> {
    this.assertAdmin(user);
    const page = this.clampPositiveInteger(query.page, 1, 10000);
    const limit = this.clampPositiveInteger(query.limit, 25, 100);
    const filter = this.adminEnrollmentFilter(query);
    const skip = (page - 1) * limit;
    const [docs, total, summary] = await Promise.all([
      this.enrollments.find(filter).sort({ updatedAt: -1, createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.enrollments.countDocuments(filter).exec(),
      this.adminEnrollmentSummary()
    ]);
    return {
      items: docs.map((doc) => this.toAdminEnrollmentListItem(doc)),
      summary,
      page,
      limit,
      total
    };
  }

  async getAdminEnrollment(enrollmentId: string, user: AuthenticatedUser): Promise<AdminEnrollmentDetail> {
    this.assertAdmin(user);
    const enrollment = await this.findEnrollment(enrollmentId);
    return this.toAdminEnrollmentDetail(enrollment);
  }

  async createAdminEnrollment(request: AdminCreateEnrollmentRequest, user: AuthenticatedUser): Promise<AdminEnrollmentDetail> {
    this.assertAdmin(user);
    const created = await this.enrollStudent({
      studentId: request.studentId,
      batchId: request.batchId,
      status: request.status,
      actorUserId: user.sub
    });
    const detail = await this.getAdminEnrollment(String(created.id), user);
    await this.auditLogs?.record({
      actor: user,
      action: 'admin.enrollments.create',
      resourceType: 'enrollment',
      resourceId: detail.id,
      resourceLabel: detail.batchName,
      targetUserId: detail.studentId,
      metadata: { summary: `Created enrollment for ${detail.studentName}`, batchId: detail.batchId, status: detail.status },
      after: { studentId: detail.studentId, batchId: detail.batchId, status: detail.status }
    });
    return detail;
  }

  async updateAdminEnrollment(
    enrollmentId: string,
    request: AdminUpdateEnrollmentRequest,
    user: AuthenticatedUser
  ): Promise<AdminEnrollmentDetail> {
    this.assertAdmin(user);
    if (!request.status) {
      return this.getAdminEnrollment(enrollmentId, user);
    }
    await this.updateEnrollmentStatus(enrollmentId, request.status, user.sub);
    const detail = await this.getAdminEnrollment(enrollmentId, user);
    await this.auditLogs?.record({
      actor: user,
      action: 'admin.enrollments.update',
      resourceType: 'enrollment',
      resourceId: detail.id,
      resourceLabel: detail.batchName,
      targetUserId: detail.studentId,
      metadata: { summary: `Updated enrollment for ${detail.studentName}`, batchId: detail.batchId, status: detail.status },
      after: { status: detail.status }
    });
    return detail;
  }

  async transitionAdminEnrollment(
    enrollmentId: string,
    status: StudentEnrollmentStatus,
    user: AuthenticatedUser
  ): Promise<AdminEnrollmentDetail> {
    this.assertAdmin(user);
    await this.updateEnrollmentStatus(enrollmentId, status, user.sub);
    const detail = await this.getAdminEnrollment(enrollmentId, user);
    await this.auditLogs?.record({
      actor: user,
      action: this.adminEnrollmentTransitionAction(status),
      resourceType: 'enrollment',
      resourceId: detail.id,
      resourceLabel: detail.batchName,
      targetUserId: detail.studentId,
      metadata: { summary: `Set ${detail.studentName} enrollment to ${detail.status}`, batchId: detail.batchId },
      after: { status: detail.status }
    });
    return detail;
  }

  async enrollStudent(input: EnrollStudentInput): Promise<Record<string, unknown>> {
    const status = input.status ?? 'active';
    this.assertKnownStatus(status);
    const [batch, student] = await Promise.all([this.findBatch(input.batchId), this.findUser(input.studentId)]);
    if (!student.roles.includes('STUDENT')) {
      throw new BadRequestException('Only student users can be enrolled in a batch.');
    }
    if (status !== 'active') return this.createEnrollment(input, batch, student, status);
    return this.withEnrollmentLock(batch.id, async locked => {
      this.assertBatchOpenForEnrollment(locked);
      if (locked.isPrivateBooking) throw new ConflictException('Private lesson access is managed by its booking.');
      await this.assertNoActiveEnrollment(input.studentId, input.batchId);
      await this.assertBatchHasCapacity(locked);
      return this.createEnrollment(input, locked, student, status);
    });
  }

  async hasPaidBookings(batchId: string): Promise<boolean> {
    return Boolean(await this.enrollments.exists({ batchId, status: 'active', $or: [{ paymentOrderId: { $type: 'string' } }, { paymentId: { $type: 'string' } }], deletedAt: { $exists: false } }));
  }

  private async withEnrollmentLock<T>(batchId: string, handler: (batch: BatchMongoDocument) => Promise<T>): Promise<T> {
    const token = randomUUID();
    const locked = await this.batches.findOneAndUpdate({ _id: batchId, status: 'ACTIVE', deletedAt: { $exists: false }, $or: [{ enrollmentLockUntil: { $exists: false } }, { enrollmentLockUntil: { $lt: new Date() } }] }, { $set: { enrollmentLockToken: token, enrollmentLockUntil: new Date(Date.now() + 120000) } }, { new: true }).exec();
    if (!locked) throw new ConflictException('Enrollment is being updated. Please try again.');
    try { return await handler(locked); }
    finally { await this.batches.updateOne({ _id: batchId, enrollmentLockToken: token }, { $unset: { enrollmentLockToken: '', enrollmentLockUntil: '' } }, { timestamps: false }); }
  }

  async selfEnrollStudent(user: AuthenticatedUser, batchId: string): Promise<StudentEnrolledBatch> {
    this.assertStudentSelfService(user);
    const [batch, student] = await Promise.all([this.findBatch(batchId), this.findUser(user.sub)]);
    if (!student.roles.includes('STUDENT')) {
      throw new BadRequestException('Only student users can be enrolled in a batch.');
    }
    this.assertBatchOpenForEnrollment(batch);
    if (batch.isPrivateBooking || (batch.feeMinor ?? 0) > 0 || (batch.feeAmount ?? 0) > 0) {
      if (this.requiresPayment(batch)) throw new HttpException('This class requires verified payment. Choose Pay and enroll to continue.', HttpStatus.PAYMENT_REQUIRED);
      throw new ForbiddenException('Paid classes require a verified booking payment.');
    }
    const token = randomUUID();
    const locked = await this.batches.findOneAndUpdate({_id:batch.id,status:'ACTIVE',deletedAt:{$exists:false},$or:[{enrollmentLockUntil:{$exists:false}},{enrollmentLockUntil:{$lt:new Date()}}]},{$set:{enrollmentLockToken:token,enrollmentLockUntil:new Date(Date.now()+120000)}},{new:true}).exec();
    if(!locked) throw new ConflictException('Enrollment is being updated. Please try again.');
    try {
      await this.assertNoActiveEnrollment(user.sub, batch.id);
      await this.assertBatchHasCapacity(locked);
      await this.createEnrollment({ studentId: user.sub, batchId: batch.id, status: 'active', actorUserId: user.sub }, locked, student, 'active');
      return await this.findStudentBatch(user.sub, batch.id);
    } finally {
      await this.batches.updateOne({_id:batch.id,enrollmentLockToken:token},{$unset:{enrollmentLockToken:'',enrollmentLockUntil:''}},{timestamps:false});
    }
  }

  async selfCancelStudentEnrollment(user: AuthenticatedUser, batchId: string): Promise<Record<string, unknown>> {
    this.assertStudentSelfService(user);
    const existing = await this.enrollments.findOne({ studentId: user.sub, batchId, ...ACTIVE_ACCESS_FILTER }).exec();
    if (existing?.paymentOrderId || existing?.paymentId) throw new ConflictException('Manage paid access through its booking or payment so cancellation and refund stay together.');
    if (!existing) {
      throw new NotFoundException('Active student enrollment not found.');
    }
    return this.transitionEnrollment(existing.id, 'cancelled', user.sub);
  }

  private async createEnrollment(
    input: EnrollStudentInput,
    batch: BatchMongoDocument,
    student: UserMongoDocument,
    status: StudentEnrollmentStatus,
    paymentId?: string
  ): Promise<Record<string, unknown>> {
    const now = new Date();
    try {
      const enrollment = await this.enrollments.create({
        studentId: student.id,
        studentName: student.displayName ?? student.name,
        studentEmail: student.email,
        courseId: batch.courseId,
        batchId: batch.id,
        batchName: batch.name,
        teacherId: batch.teacherId,
        status,
        enrolledAt: status === 'active' || status === 'pending' ? now : undefined,
        createdBy: input.actorUserId,
        updatedBy: input.actorUserId,
        scheduleEvents: [scheduleEvent('enrollment', {reason: status})],
        ...(paymentId ? { paymentId } : {}),
        ...this.statusTimestamp(status, now)
      });
      return this.serialize(enrollment);
    } catch (error) {
      if (this.isDuplicateKey(error)) {
        throw new ConflictException('Student is already actively enrolled in this batch.');
      }
      throw error;
    }
  }

  async bulkEnrollStudents(input: { batchId: string; studentIds: string[]; status?: StudentEnrollmentStatus; actorUserId?: string }): Promise<Record<string, unknown>[]> {
    const uniqueStudentIds = [...new Set(input.studentIds.map((id) => id.trim()).filter(Boolean))];
    if (!uniqueStudentIds.length) {
      throw new BadRequestException('At least one student id is required.');
    }
    const created: Record<string, unknown>[] = [];
    for (const studentId of uniqueStudentIds) {
      created.push(
        await this.enrollStudent({
          batchId: input.batchId,
          studentId,
          status: input.status,
          actorUserId: input.actorUserId
        })
      );
    }
    return created;
  }

  cancelEnrollment(enrollmentId: string, actorUserId?: string): Promise<Record<string, unknown>> {
    return this.transitionEnrollment(enrollmentId, 'cancelled', actorUserId);
  }

  suspendEnrollment(enrollmentId: string, actorUserId?: string): Promise<Record<string, unknown>> {
    return this.transitionEnrollment(enrollmentId, 'suspended', actorUserId);
  }

  reactivateEnrollment(enrollmentId: string, actorUserId?: string): Promise<Record<string, unknown>> {
    return this.transitionEnrollment(enrollmentId, 'active', actorUserId);
  }

  completeEnrollment(enrollmentId: string, actorUserId?: string): Promise<Record<string, unknown>> {
    return this.transitionEnrollment(enrollmentId, 'completed', actorUserId);
  }

  updateEnrollmentStatus(enrollmentId: string, status: StudentEnrollmentStatus, actorUserId?: string): Promise<Record<string, unknown>> {
    return this.transitionEnrollment(enrollmentId, status, actorUserId);
  }

  /** Caller must scope batch IDs to records they own before requesting roster names. */
  async listFilterStudents(batchIds: string[]): Promise<Array<{ id: string; label: string }>> {
    if (!batchIds.length) return [];
    const docs = await this.enrollments.find({ batchId: { $in: batchIds }, deletedAt: { $exists: false } })
      .sort({ studentName: 1, studentEmail: 1 }).exec();
    const students = new Map<string, { id: string; label: string }>();
    for (const doc of docs) {
      const student = this.toRosterItem(doc);
      students.set(student.userId, { id: student.userId, label: student.email ? `${student.displayName} · ${student.email}` : student.displayName });
    }
    return [...students.values()].sort((a, b) => a.label.localeCompare(b.label));
  }

  async listBatchRoster(batchId: string, options: { includeInactive?: boolean } = {}): Promise<StudentEnrollmentRosterItem[]> {
    const filter: Record<string, unknown> = {
      batchId,
      deletedAt: { $exists: false }
    };
    if (!options.includeInactive) {
      filter.status = 'active';
    }
    const docs = await this.enrollments.find(filter).sort({ studentName: 1, studentEmail: 1, enrolledAt: 1 }).exec();
    return docs.map((doc) => this.toRosterItem(doc));
  }

  async listEnrollmentsByBatch(batchId: string, options: { includeInactive?: boolean } = {}): Promise<Record<string, unknown>[]> {
    const filter: Record<string, unknown> = {
      batchId,
      deletedAt: { $exists: false }
    };
    if (!options.includeInactive) {
      filter.status = 'active';
    }
    const docs = await this.enrollments.find(filter).sort({ updatedAt: -1 }).exec();
    return docs.map((doc) => this.serialize(doc));
  }

  async listStudentBatches(studentId: string, options: { status?: StudentEnrollmentStatus } = {}): Promise<StudentEnrolledBatch[]> {
    const filter: Record<string, unknown> = {
      studentId,
      deletedAt: { $exists: false },
      status: options.status ?? 'active'
    };
    const enrollments = await this.enrollments.find(filter).sort({ enrolledAt: -1 }).exec();
    if (!enrollments.length) {
      return [];
    }
    const batchIds = enrollments.map((enrollment) => enrollment.batchId);
    const [batches, scheduleMap, countMap, teachers] = await Promise.all([
      this.batches.find({ _id: { $in: batchIds }, deletedAt: { $exists: false } }).exec(),
      this.scheduleMap(batchIds),
      this.activeCountByBatchIds(batchIds),
      this.teacherMap(enrollments.map((enrollment) => enrollment.teacherId).filter((id): id is string => Boolean(id)))
    ]);
    const batchMap = new Map(batches.map((batch) => [batch.id, batch]));
    return enrollments
      .map((enrollment) => {
        const batch = batchMap.get(enrollment.batchId);
        if (!batch) {
          return null;
        }
        const schedules = scheduleMap.get(batch.id) ?? [];
        const teacher = teachers.get(batch.teacherId);
        return this.toStudentBatch(enrollment, batch, schedules, countMap.get(batch.id) ?? 0, teacher);
      })
      .filter((batch): batch is StudentEnrolledBatch => Boolean(batch));
  }

  async listAvailableBatches(studentId?: string): Promise<StudentEnrolledBatch[]> {
    const batches = await this.batches.find({ isPrivateBooking: { $ne: true }, status: 'ACTIVE', deletedAt: { $exists: false }, endDate:{$gte:new Date()} }).sort({ startDate: 1, name: 1 }).exec();
    if (!batches.length) {
      return [];
    }
    const batchIds = batches.map((batch) => batch.id);
    const [inventory, teachers, enrollments] = await Promise.all([
      this.classInventory(batches),
      this.teacherMap(batches.map((batch) => batch.teacherId).filter(Boolean)),
      studentId
        ? this.enrollments.find({ studentId, batchId: { $in: batchIds }, deletedAt: { $exists: false }, status: 'active' }).exec()
        : Promise.resolve([])
    ]);
    const enrollmentMap = new Map(enrollments.map((enrollment) => [enrollment.batchId, enrollment]));
    return batches.flatMap((batch) => {
      const { schedules, enrolledCount, placesAvailable, times } = inventory.get(batch.id)!;
      if (!times.length) return [];
      const view = this.toStudentBatch(enrollmentMap.get(batch.id) ?? null, batch, schedules, enrolledCount, teachers.get(batch.teacherId), times[0]);
      return [{ ...view, placesAvailable }];
    });
  }

  async isStudentEnrolledInBatch(studentId: string, batchId: string): Promise<boolean> {
    return Boolean(await this.enrollments.exists({ studentId, batchId, ...ACTIVE_ACCESS_FILTER }));
  }

  async isStudentHistoricallyEnrolledInBatch(studentId: string, batchId: string): Promise<boolean> {
    return Boolean(
      await this.enrollments.exists({
        studentId,
        batchId,
        deletedAt: { $exists: false },
        status: { $in: HISTORICAL_CLASS_ACCESS_STATUSES }
      })
    );
  }

  async listStudentClassHistoryBatchIds(studentId: string): Promise<string[]> {
    const enrollments = await this.enrollments
      .find({
        studentId,
        deletedAt: { $exists: false },
        status: { $in: HISTORICAL_CLASS_ACCESS_STATUSES }
      })
      .select({ batchId: 1 })
      .exec();
    return [...new Set(enrollments.map((enrollment) => enrollment.batchId).filter(Boolean))];
  }

  async assertStudentEnrolledInBatch(studentId: string, batchId: string): Promise<void> {
    if (!(await this.isStudentEnrolledInBatch(studentId, batchId))) {
      throw new ForbiddenException('Student is not enrolled in this batch.');
    }
  }

  async countActiveByBatch(batchId: string, session?: ClientSession): Promise<number> {
    const query = this.enrollments.countDocuments({ batchId, ...ACTIVE_ACCESS_FILTER });
    return (session ? query.session(session) : query).exec();
  }

  async activeCountByBatchIds(batchIds: readonly string[]): Promise<Map<string, number>> {
    if (!batchIds.length) {
      return new Map();
    }
    const docs = await this.enrollments.find({ batchId: { $in: [...new Set(batchIds)] }, ...ACTIVE_ACCESS_FILTER }).select({ batchId: 1 }).exec();
    return docs.reduce((map, doc) => {
      map.set(doc.batchId, (map.get(doc.batchId) ?? 0) + 1);
      return map;
    }, new Map<string, number>());
  }

  async assertCanViewRoster(batchId: string, user: AuthenticatedUser): Promise<void> {
    const batch = await this.findBatch(batchId);
    if (this.isAdmin(user) || (user.roles.includes('TEACHER') && batch.teacherId === user.sub)) {
      return;
    }
    throw new ForbiddenException('You are not allowed to view this batch roster.');
  }

  private async transitionEnrollment(enrollmentId: string, status: StudentEnrollmentStatus, actorUserId?: string): Promise<Record<string, unknown>> {
    this.assertKnownStatus(status);
    const existing = await this.enrollments.findOne({ _id: enrollmentId, deletedAt: { $exists: false } }).exec();
    if (!existing) {
      throw new NotFoundException('Student enrollment not found.');
    }
    if (existing.status === status) return this.serialize(existing);
    if (existing.paymentId && actorUserId !== `payment:${existing.paymentId}` && (status === 'cancelled' || (status === 'active' && existing.status === 'cancelled'))) throw new ConflictException('Manage purchased access through its payment and refund.');
    if (existing.paymentOrderId && (status === 'cancelled' || (status === 'active' && existing.status === 'cancelled'))) throw new ConflictException('Manage purchased access through its booking and refund.');
    if (status === 'active') return this.withEnrollmentLock(existing.batchId, async locked => {
      await this.assertNoActiveEnrollment(existing.studentId, existing.batchId, existing.id);
      await this.assertBatchHasCapacity(locked);
      return this.writeEnrollmentStatus(existing, status, actorUserId);
    });
    return this.writeEnrollmentStatus(existing, status, actorUserId);
  }

  private async writeEnrollmentStatus(existing: StudentEnrollmentMongoDocument, status: StudentEnrollmentStatus, actorUserId?: string): Promise<Record<string, unknown>> {
    const enrollmentId = existing.id;
    const now = new Date();
    const updated = await this.enrollments.findOneAndUpdate(
      { _id: enrollmentId, deletedAt: { $exists: false } },
      {
        $push: {scheduleEvents: scheduleEvent('enrollment', {reason:status})},
        $set: {
          status,
          updatedBy: actorUserId,
          ...(status === 'active' ? { enrolledAt: existing.enrolledAt ?? now } : {}),
          ...this.statusTimestamp(status, now)
        },
        ...(status === 'active'
          ? {
              $unset: {
                cancelledAt: '',
                suspendedAt: '',
                completedAt: ''
              }
            }
          : {})
      },
      { new: true }
    ).exec();
    if (!updated) {
      throw new NotFoundException('Student enrollment not found.');
    }
    return this.serialize(updated);
  }

  private async findEnrollment(enrollmentId: string): Promise<StudentEnrollmentMongoDocument> {
    const enrollment = await this.enrollments.findOne({ _id: enrollmentId, deletedAt: { $exists: false } }).exec();
    if (!enrollment) {
      throw new NotFoundException('Student enrollment not found.');
    }
    return enrollment;
  }

  private adminEnrollmentFilter(query: AdminEnrollmentListQuery): Record<string, unknown> {
    const filter: Record<string, unknown> = {
      deletedAt: { $exists: false }
    };
    if (query.courseId?.trim()) {
      filter.courseId = query.courseId.trim();
    }
    if (query.batchId?.trim()) {
      filter.batchId = query.batchId.trim();
    }
    if (query.studentId?.trim()) {
      filter.studentId = query.studentId.trim();
    }
    if (query.status && query.status !== 'all') {
      if (!ADMIN_ENROLLMENT_STATUSES.has(query.status)) {
        throw new BadRequestException('Unsupported enrollment status.');
      }
      filter.status = query.status;
    }
    const search = query.search?.trim();
    if (search) {
      const regex = new RegExp(this.escapeRegex(search), 'i');
      filter.$or = [{ studentName: regex }, { studentEmail: regex }, { batchName: regex }, { courseId: regex }];
    }
    return filter;
  }

  private async adminEnrollmentSummary(): Promise<AdminEnrollmentSummary> {
    const recentSince = new Date(Date.now() - ADMIN_RECENT_ENROLLMENT_WINDOW_MS);
    const [totalEnrollments, activeEnrollments, suspendedEnrollments, recentlyAdded] = await Promise.all([
      this.enrollments.countDocuments({ deletedAt: { $exists: false } }).exec(),
      this.enrollments.countDocuments({ ...ACTIVE_ACCESS_FILTER }).exec(),
      this.enrollments.countDocuments({ status: 'suspended', deletedAt: { $exists: false } }).exec(),
      this.enrollments.countDocuments({ deletedAt: { $exists: false }, createdAt: { $gte: recentSince } }).exec()
    ]);
    return {
      totalEnrollments,
      activeEnrollments,
      suspendedEnrollments,
      recentlyAdded,
      lowEnrollmentBatches: 0
    };
  }

  private toAdminEnrollmentListItem(doc: StudentEnrollmentMongoDocument): AdminEnrollmentListItem {
    return {
      id: doc.id,
      studentId: doc.studentId,
      studentName: doc.studentName?.trim() || doc.studentEmail?.split('@')[0] || 'Student',
      studentEmail: doc.studentEmail ?? '',
      ...(doc.courseId ? { courseId: doc.courseId } : {}),
      batchId: doc.batchId,
      batchName: doc.batchName ?? 'Unknown batch',
      ...(doc.teacherId ? { teacherId: doc.teacherId } : {}),
      status: doc.status,
      access: this.enrollmentAccessImpact(doc.status),
      ...(doc.enrolledAt ? { enrolledAt: doc.enrolledAt.toISOString() } : {}),
      ...(doc.completedAt ? { completedAt: doc.completedAt.toISOString() } : {}),
      ...(doc.cancelledAt ? { cancelledAt: doc.cancelledAt.toISOString() } : {}),
      ...(doc.suspendedAt ? { suspendedAt: doc.suspendedAt.toISOString() } : {}),
      ...(doc.createdAt ? { createdAt: doc.createdAt.toISOString() } : {}),
      ...(doc.updatedAt ? { updatedAt: doc.updatedAt.toISOString() } : {})
    };
  }

  private toAdminEnrollmentDetail(doc: StudentEnrollmentMongoDocument): AdminEnrollmentDetail {
    return {
      ...this.toAdminEnrollmentListItem(doc),
      ...(doc.createdBy ? { createdBy: doc.createdBy } : {}),
      ...(doc.updatedBy ? { updatedBy: doc.updatedBy } : {})
    };
  }

  private enrollmentAccessImpact(status: StudentEnrollmentStatus): { canAccessClassSessions: boolean; reason: string } {
    if (status === 'active') {
      return {
        canAccessClassSessions: true,
        reason: 'Active enrollment grants class-session access.'
      };
    }
    return {
      canAccessClassSessions: false,
      reason: `${this.titleCase(status)} enrollment does not grant class-session access.`
    };
  }

  private clampPositiveInteger(value: unknown, fallback: number, max: number): number {
    const parsed = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(parsed) || parsed < 1) {
      return fallback;
    }
    return Math.min(Math.floor(parsed), max);
  }

  private assertAdmin(user: AuthenticatedUser): void {
    if (!this.isAdmin(user)) {
      throw new ForbiddenException('Admin access required.');
    }
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private async assertNoActiveEnrollment(studentId: string, batchId: string, excludeId?: string): Promise<void> {
    const filter: Record<string, unknown> = {
      studentId,
      batchId,
      ...ACTIVE_ACCESS_FILTER
    };
    if (excludeId) {
      filter._id = { $ne: excludeId };
    }
    if (await this.enrollments.exists(filter)) {
      throw new ConflictException('Student is already actively enrolled in this batch.');
    }
  }

  private async assertBatchHasCapacity(batch: BatchMongoDocument): Promise<void> {
    const enrolledCount = await this.countActiveByBatch(batch.id);
    if (enrolledCount + (batch.paymentReservedCount ?? 0) + (await this.countPaymentCheckoutHolds(batch.id)) >= batch.maxCapacity) {
      throw new ConflictException('This batch is full.');
    }
  }

  private assertBatchOpenForEnrollment(batch: BatchMongoDocument): void {
    if (batch.status !== 'ACTIVE' || (batch.endDate && batch.endDate < new Date())) {
      throw new BadRequestException('This batch is not open for enrollment.');
    }
  }

  private assertStudentSelfService(user: AuthenticatedUser): void {
    if (!user.roles.includes('STUDENT')) {
      throw new ForbiddenException('Only student accounts can manage their own enrollments.');
    }
  }

  private async findStudentBatch(studentId: string, batchId: string): Promise<StudentEnrolledBatch> {
    const batches = await this.listStudentBatches(studentId);
    const batch = batches.find((item) => item.id === batchId);
    if (!batch) {
      throw new NotFoundException('Student batch enrollment not found.');
    }
    return batch;
  }

  private async findBatch(batchId: string): Promise<BatchMongoDocument> {
    const batch = await this.batches.findOne({ _id: batchId, deletedAt: { $exists: false } }).exec();
    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }
    return batch;
  }

  private async findUser(userId: string): Promise<UserMongoDocument> {
    const user = await this.users.findOne({ _id: userId, deletedAt: { $exists: false } }).exec();
    if (!user) {
      throw new NotFoundException('Student not found.');
    }
    return user;
  }

  private async scheduleMap(batchIds: readonly string[]): Promise<Map<string, BatchScheduleMongoDocument[]>> {
    const schedules = await this.schedules.find({ batchId: { $in: [...new Set(batchIds)] } }).sort({ dayOfWeek: 1 }).exec();
    return schedules.reduce((map, schedule) => {
      const list = map.get(schedule.batchId) ?? [];
      list.push(schedule);
      map.set(schedule.batchId, list);
      return map;
    }, new Map<string, BatchScheduleMongoDocument[]>());
  }

  private async teacherMap(teacherIds: readonly string[]): Promise<Map<string, UserMongoDocument>> {
    if (!teacherIds.length) {
      return new Map();
    }
    const teachers = await this.users.find({ _id: { $in: [...new Set(teacherIds)] }, deletedAt: { $exists: false } }).exec();
    return new Map(teachers.map((teacher) => [teacher.id, teacher]));
  }

  private toRosterItem(doc: StudentEnrollmentMongoDocument): StudentEnrollmentRosterItem {
    return {
      id: doc.studentId,
      enrollmentId: doc.id,
      userId: doc.studentId,
      displayName: doc.studentName?.trim() || doc.studentEmail?.split('@')[0] || 'Student',
      email: doc.studentEmail ?? '',
      status: doc.status,
      joinedAt: (doc.enrolledAt ?? doc.createdAt ?? new Date()).toISOString()
    };
  }

  private toStudentBatch(
    enrollment: Pick<StudentEnrollmentMongoDocument, 'status' | 'paymentOrderId'> | null,
    batch: BatchMongoDocument,
    schedules: BatchScheduleMongoDocument[],
    enrolledCount: number,
    teacher?: UserMongoDocument,
    nextStart = this.nextClassStart(batch, schedules)
  ): StudentEnrolledBatch {
    return {
      id: batch.id,
      title: batch.name,
      subject: batch.courseName ?? 'General course',
      teacherId: batch.teacherId,
      teacherName: teacher?.displayName ?? teacher?.name ?? 'Teacher',
      teacherTitle: 'Class instructor',
      schedule: `${this.scheduleLabel(schedules)} (${batch.scheduleTimezone??process.env.LEGACY_SCHEDULE_TIMEZONE??'UTC'})`,
      durationMinutes: 60,
      totalWeeks: Math.max(1, schedules.length * 12),
      enrolledCount,
      capacity: batch.maxCapacity,
      feeAmount: this.batchFeeAmount(batch),
      ...(enrollment?.paymentOrderId ? { paymentOrderId: enrollment.paymentOrderId } : {}),
      ...batchMoneyFields(batch),
      priceMinor: batch.feeMinor,
      currency: batch.feeCurrency ?? batch.currency,
      // The portal routes priced classes to the invoiced booking form unless direct checkout is requested.
      paymentRequired: !this.config?.get<boolean>('BOOKINGS_ENABLED', false) && this.requiresPayment(batch) && (batch.feeCurrency ?? batch.currency) === 'USD',
      startsAt: nextStart.toISOString(),
      ...(enrollment?.status ? { enrollmentStatus: enrollment.status } : {})
    };
  }

  private batchFeeAmount(batch: BatchMongoDocument): number {
    const value = typeof batch.feeAmount === 'number' ? batch.feeAmount : 0;
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  private serialize(doc: StudentEnrollmentMongoDocument): Record<string, unknown> {
    return {
      id: doc.id,
      studentId: doc.studentId,
      studentName: doc.studentName,
      studentEmail: doc.studentEmail,
      courseId: doc.courseId,
      batchId: doc.batchId,
      batchName: doc.batchName,
      teacherId: doc.teacherId,
      status: doc.status,
      enrolledAt: doc.enrolledAt?.toISOString(),
      completedAt: doc.completedAt?.toISOString(),
      cancelledAt: doc.cancelledAt?.toISOString(),
      suspendedAt: doc.suspendedAt?.toISOString(),
      createdBy: doc.createdBy,
      updatedBy: doc.updatedBy,
      createdAt: doc.createdAt?.toISOString(),
      updatedAt: doc.updatedAt?.toISOString()
    };
  }

  private adminEnrollmentTransitionAction(status: StudentEnrollmentStatus): string {
    switch (status) {
      case 'active':
        return 'admin.enrollments.reactivate';
      case 'cancelled':
        return 'admin.enrollments.cancel';
      case 'completed':
        return 'admin.enrollments.complete';
      case 'suspended':
        return 'admin.enrollments.suspend';
      case 'pending':
      default:
        return 'admin.enrollments.update';
    }
  }

  private scheduleLabel(schedules: BatchScheduleMongoDocument[]): string {
    if (!schedules.length) {
      return 'Schedule to be announced';
    }
    return schedules.map((schedule) => `${this.titleCase(schedule.dayOfWeek)} at ${schedule.startTime}`).join(', ');
  }

  private nextClassStart(batch: BatchMongoDocument, schedules: BatchScheduleMongoDocument[]): Date {
    const plan = planClassSessions(batch,schedules);
    return plan.find(item=>item.scheduledAt>=new Date())?.scheduledAt ?? plan[0]?.scheduledAt ?? batch.startDate;
  }

  private statusTimestamp(status: StudentEnrollmentStatus, date: Date): Partial<StudentEnrollmentDocument> {
    if (status === 'completed') {
      return { completedAt: date };
    }
    if (status === 'cancelled') {
      return { cancelledAt: date };
    }
    if (status === 'suspended') {
      return { suspendedAt: date };
    }
    return {};
  }

  private assertKnownStatus(status: StudentEnrollmentStatus): void {
    if (!STUDENT_ENROLLMENT_STATUSES.includes(status)) {
      throw new BadRequestException('Unsupported enrollment status.');
    }
  }

  private isAdmin(user: AuthenticatedUser): boolean {
    return user.roles.includes('ADMIN') || user.roles.includes('SUPER_ADMIN');
  }

  private isDuplicateKey(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: number }).code === 11000;
  }

  private titleCase(value: string): string {
    return value.toLowerCase().replace(/^\w/, (char) => char.toUpperCase());
  }
}
