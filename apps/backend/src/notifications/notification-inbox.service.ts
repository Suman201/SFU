import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Model } from 'mongoose';
import type { InboxNotification } from '@native-sfu/contracts';
import { UserDocument, UserMongoDocument } from '../database/schemas';
import { BookingOrderDocument } from '../bookings/booking.schema';
import { CalendarNoticeDocument } from '../scheduling/calendar-notice.schema';
import { InboxReadDocument } from './inbox-read.schema';

@Injectable()
export class NotificationInboxService {
  constructor(
    @InjectModel(UserDocument.name) private readonly users: Model<UserMongoDocument>,
    @InjectModel(CalendarNoticeDocument.name) private readonly classes: Model<CalendarNoticeDocument>,
    @InjectModel(BookingOrderDocument.name) private readonly orders: Model<BookingOrderDocument>,
    @InjectModel(InboxReadDocument.name) private readonly reads: Model<InboxReadDocument>,
  ) {}

  async list(userId: string, teacher: boolean): Promise<InboxNotification[]> {
    const [classes, user, orders] = await Promise.all([
      this.classes.find({ userId, availableAt: { $lte: new Date() }, emailStatus: { $ne: 'void' } })
        .sort({ availableAt: -1 }).limit(50).lean(),
      teacher ? this.users.findById(userId).select({ tutorOnboardingNotices: 1 }).lean() : null,
      this.orders.find({ [teacher ? 'teacherId' : 'studentId']: userId,
        $or: [{ status: 'confirmed' }, { cancelledAt: { $exists: true } }, { refundedMinor: { $gt: 0 } }],
      }).select('_id title status createdAt updatedAt paidAt cancelledAt refundedMinor')
        .sort({ updatedAt: -1 }).limit(50).lean(),
    ]);
    const items: InboxNotification[] = classes.map(n => ({
      id: `class:${n._id}`, title: n.title, body: n.body, category: 'Classes', path: '/calendar',
      createdAt: n.availableAt.toISOString(), ...(n.readAt ? { readAt: n.readAt.toISOString() } : {}),
    }));
    for (const n of user?.tutorOnboardingNotices ?? []) items.push({
      id: `tutor:${n.id}`, title: n.title, body: n.body, category: 'Teaching profile', path: '/teacher/profile',
      createdAt: n.createdAt, ...(n.readAt ? { readAt: n.readAt } : {}),
    });
    const bookingItems: InboxNotification[] = [];
    const path = teacher ? '/teacher/bookings' : '/bookings';
    for (const order of orders) {
      const add = (event: string, title: string, body: string, at: Date) => bookingItems.push({
        id: `booking:${order._id}:${event}`, category: 'Bookings', path, title, body: `${order.title}: ${body}`,
        createdAt: at.toISOString(),
      });
      if (order.status === 'confirmed') add('confirmed', 'Booking confirmed', 'Your booking is confirmed. Open it for the lesson time and details.', order.paidAt ?? order.createdAt);
      if (order.cancelledAt) add('cancelled', 'Booking cancelled', 'This booking has been cancelled. Open it for the latest details.', order.cancelledAt);
      if (order.refundedMinor > 0) add(`refunded:${order.refundedMinor}`, 'Refund confirmed', 'A refund has been confirmed. Open the booking for the amount and billing documents.', order.updatedAt);
    }
    if (bookingItems.length) {
      const receipts = new Map((await this.reads.find({ _id: { $in: bookingItems.map(n => this.key(userId, n.id)) } }).lean())
        .map(r => [r._id, r.readAt.toISOString()]));
      for (const n of bookingItems) {
        const readAt = receipts.get(this.key(userId, n.id));
        items.push({ ...n, ...(readAt ? { readAt } : {}) });
      }
    }
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)).slice(0, 50);
  }

  async markRead(userId: string, teacher: boolean, ids: string[]) {
    // Validate ownership against the server feed before changing any source.
    const available = new Set((await this.list(userId, teacher)).map(n => n.id));
    if (ids.some(id => !available.has(id))) throw new BadRequestException('One or more updates are unavailable. Refresh notifications and try again.');
    const now = new Date();
    const classIds = ids.filter(id => id.startsWith('class:')).map(id => id.slice(6));
    const tutorIds = ids.filter(id => id.startsWith('tutor:')).map(id => id.slice(6));
    await Promise.all([
      classIds.length ? this.classes.updateMany({ _id: { $in: classIds }, userId, readAt: { $exists: false } }, { $set: { readAt: now } }) : null,
      tutorIds.length ? this.users.updateOne({ _id: userId }, { $set: { 'tutorOnboardingNotices.$[notice].readAt': now.toISOString() } },
        { arrayFilters: [{ 'notice.id': { $in: tutorIds }, 'notice.readAt': { $exists: false } }] }) : null,
      ...ids.filter(id => id.startsWith('booking:')).map(async id => {
        try { await this.reads.updateOne({ _id: this.key(userId, id) }, { $setOnInsert: { readAt: now } }, { upsert: true }); }
        catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
      }),
    ]);
    return { readIds: ids };
  }

  private key(userId: string, id: string): string {
    return createHash('sha256').update(`${userId}\0${id}`).digest('hex');
  }
}
