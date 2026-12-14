/** Account-owned updates from classes, bookings and tutor application reviews. */
export interface InboxNotification {
  id: string;
  title: string;
  body: string;
  category: 'Classes' | 'Bookings' | 'Teaching profile';
  path: string;
  createdAt: string;
  readAt?: string;
}
