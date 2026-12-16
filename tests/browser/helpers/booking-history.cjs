'use strict';

const { randomUUID } = require('node:crypto');

async function seedBookingHistory(stack) {
  const orders = stack.connection.db.collection('booking_orders');
  const { student, teacher, other, secondTeacher } = stack.users;
  const createdAt = new Date(Date.now() - 86400000);
  const topics = ['Linear equations', 'Coordinate geometry', 'Vectors and motion', 'Quadratic functions', 'Statistics'];
  const rows = Array.from({ length: 105 }, (_, i) => {
    const startsAt = new Date(Date.now() + (i + 2) * 3600000);
    return {
      _id: 'history-' + String(i).padStart(3, '0'),
      requestId: randomUUID(), kind: 'batch', batchId: randomUUID(),
      studentId: student.id, studentName: 'Sam Lee',
      teacherId: teacher.id, teacherName: 'Avery Morgan',
      title: i === 0 ? 'Algebra [review]' : topics[i % topics.length] + ' · Lesson ' + i,
      status: i === 0 ? 'cancelled' : 'confirmed', startsAt,
      endsAt: new Date(+startsAt + 3600000), expiresAt: createdAt,
      cancellationDeadline: new Date(+startsAt - 3600000), createdAt, updatedAt: createdAt,
      invoiceSource: { totalMinor: 3000, netMinor: 2500, taxMinor: 500, taxRateBps: 2000, currency: 'USD' },
      refundedMinor: 0, refundPendingMinor: 0, invoiceId: randomUUID(),
    };
  });
  await orders.insertMany([...rows, {
    ...rows[0], _id: 'private', studentId: other.id, teacherId: secondTeacher.id,
  }]);
  return rows;
}
module.exports = { seedBookingHistory };
