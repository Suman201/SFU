import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BookingOrderDocument, BookingOrderSchema } from '../bookings/booking.schema';
import { CalendarNoticeDocument, CalendarNoticeSchema } from '../scheduling/calendar-notice.schema';
import { InboxReadDocument, InboxReadSchema } from './inbox-read.schema';
import { NotificationInboxService } from './notification-inbox.service';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { NotificationsController } from './notifications.controller';
import { EmailModule } from './email.module';
import { PushNotificationService } from './push-notification.service';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [AuthModule, DatabaseModule, EmailModule, MongooseModule.forFeature([
    { name: CalendarNoticeDocument.name, schema: CalendarNoticeSchema },
    { name: BookingOrderDocument.name, schema: BookingOrderSchema },
    { name: InboxReadDocument.name, schema: InboxReadSchema },
  ])],
  controllers: [NotificationsController],
  providers: [PushNotificationService, NotificationsService, NotificationInboxService],
  exports: [EmailModule, PushNotificationService, NotificationsService]
})
export class NotificationsModule {}
