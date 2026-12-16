import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('payment and earnings filters apply before pagination and respect account and currency', async ({ request }) => {
  test.setTimeout(120_000);
  const stack = await startBookingStack({ paymentsEnabled: true });
  try {
    const db = stack.connection.db;
    const user = stack.users;
    const api = stack.origin + '/api/v1/';
    async function getFor(role: string) {
      const response = await request.post(api + 'auth/login', {
        data: { email: user[role].email, password: stack.password },
      });
      expect(response.ok()).toBeTruthy();
      const body = await response.json();
      const headers = { authorization: 'Bearer ' + (body.data ?? body).accessToken };
      return async (path: string, status = 200) => {
        const result = await request.get(api + path, { headers });
        expect(result.status(), path).toBe(status);
        const json = await result.json();
        return json.data ?? json;
      };
    }
    const student = await getFor('student');
    const teacher = await getFor('teacher');
    const now = Date.now();
    const payment = (status: string, index: number, studentId = user.student.id) => ({
      _id: randomUUID(), studentId, teacherId: user.teacher.id, receiptNumber: randomUUID(), status,
      batchId: randomUUID(), currency: 'EUR', amountMinor: 1000, refundedMinor: 0,
      createdAt: new Date(now - index * 1000),
    });
    await db.collection('payments').insertMany([
      ...Array.from({ length: 26 }, (_, i) => payment('succeeded', i)),
      payment('partially_refunded', 27), payment('refunded', 28), payment('refunded', 29, user.other.id),
    ]);
    const refunds = await student('payments/me?status=refunded');
    expect(refunds.total).toBe(2);
    expect(refunds.items.map((item: { status: string }) => item.status)).toEqual(['partially_refunded', 'refunded']);
    expect((await student('payments/me?status=paid&page=2')).items).toHaveLength(1);
    await student('payments/me?status=unknown', 400);
    const entry = (type: string, index: number, currency = 'EUR', teacherId = user.teacher.id) => ({
      _id: randomUUID(), key: randomUUID(), teacherId, currency, type, lines: [],
      occurredAt: new Date(now - index * 1000), memo: 'History test',
    });
    await db.collection('ledger_entries').insertMany([
      ...Array.from({ length: 31 }, (_, i) => entry('payment_captured', i)),
      entry('refund', 32), entry('refund', 33, 'USD'), entry('refund', 34, 'EUR', user.secondTeacher.id),
    ]);
    const transactions = await teacher('teacher/earnings/transactions?currency=EUR&type=refund');
    expect(transactions.total).toBe(1);
    expect(transactions.items).toMatchObject([{ type: 'refund', currency: 'EUR' }]);
    await teacher('teacher/earnings/transactions?type=unknown', 400);
  } finally {
    await stack.stop();
  }
});
