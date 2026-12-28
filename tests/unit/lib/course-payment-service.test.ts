import { PaymentService } from '@/lib/payments/payment-service';
import { AirtelMoneyAdapter } from '@/lib/payments/adapters/airtel-money.adapter';
import { reserveCoursePayment } from '@/lib/courses/payment-reservation';
import prisma from '@/lib/utils/prisma';

jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: { $transaction: jest.fn(), transaction: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() } },
}));
jest.mock('@/lib/courses/payment-reservation', () => ({ reserveCoursePayment: jest.fn() }));
jest.mock('@/lib/payments/adapters/airtel-money.adapter');
jest.mock('@/lib/payments/adapters/tnm-mpamba.adapter');
jest.mock('@/lib/payments/adapters/paychangu.adapter');
jest.mock('@/lib/payments/adapters/bank-transfer.adapters');
jest.mock('@/lib/notifications/notification-service', () => ({
  NotificationService: jest.fn().mockImplementation(() => ({ sendPaymentConfirmation: jest.fn().mockResolvedValue(undefined) })),
}));
jest.mock('@/lib/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));

const transaction = {
  id: 'txn-1', userId: 'user-1', courseId: 'course-1', amount: 500, currency: 'MWK',
  status: 'PENDING', paymentMethod: 'AIRTEL_MONEY', reference: 'ref-1', providerRef: null,
  metadata: { type: 'course_enrollment', courseId: 'course-1' }, description: 'Course',
};
const tx = {
  $queryRaw: jest.fn(),
  transaction: { findUnique: jest.fn(), update: jest.fn() },
  student: { findUnique: jest.fn() },
  course: { findUnique: jest.fn(), update: jest.fn() },
  enrollment: { createMany: jest.fn(), findUniqueOrThrow: jest.fn() },
  instructor: { update: jest.fn() },
};
const originalKey = process.env.PAYCHANGU_SECRET_KEY;

beforeEach(() => {
  jest.resetAllMocks();
  process.env.PAYCHANGU_SECRET_KEY = 'test-key';
  jest.mocked(prisma.$transaction).mockImplementation((async (callback: (client: typeof tx) => unknown) => callback(tx)) as never);
  jest.mocked(prisma.transaction.findUnique).mockResolvedValue(transaction as never);
  tx.transaction.findUnique.mockResolvedValue(transaction);
  tx.student.findUnique.mockResolvedValue({ id: 'student-1' });
  tx.course.findUnique.mockResolvedValue({ instructorId: 'instructor-1', modules: [{ id: 'module-1' }], instructor: { revenueShare: 0.7 } });
  tx.enrollment.createMany.mockResolvedValue({ count: 1 });
  tx.enrollment.findUniqueOrThrow.mockResolvedValue({ id: 'enrollment-1' });
  tx.transaction.update.mockResolvedValue({ ...transaction, status: 'COMPLETED' });
});

afterAll(() => {
  if (originalKey === undefined) delete process.env.PAYCHANGU_SECRET_KEY;
  else process.env.PAYCHANGU_SECRET_KEY = originalKey;
});

it('keeps an uncertain initiation pending instead of permitting a duplicate', async () => {
  jest.mocked(reserveCoursePayment).mockResolvedValue(transaction as never);
  jest.mocked(AirtelMoneyAdapter.prototype.initiatePayment).mockResolvedValue({ success: false, message: 'timeout' });
  const service = new PaymentService();
  await expect(service.processPayment({
    userId: 'user-1', amount: 500, method: 'AIRTEL_MONEY',
    metadata: { type: 'course_enrollment', courseId: 'course-1', phone: '0991234567' },
  })).rejects.toThrow('uncertain');
  expect(prisma.transaction.update).not.toHaveBeenCalled();
});

it('does not enrol when the provider amount does not match', async () => {
  jest.mocked(AirtelMoneyAdapter.prototype.verifyPayment).mockResolvedValue({
    verified: true, status: 'COMPLETED', metadata: { charge_id: 'ref-1', amount: 1, currency: 'MWK' },
  });
  await expect(new PaymentService().verifyPayment('ref-1')).rejects.toThrow('does not match');
  expect(tx.enrollment.createMany).not.toHaveBeenCalled();
  expect(tx.transaction.update).not.toHaveBeenCalled();
});

it('commits verified enrolment and payment together', async () => {
  jest.mocked(AirtelMoneyAdapter.prototype.verifyPayment).mockResolvedValue({
    verified: true, status: 'COMPLETED', providerReference: 'ref-1',
    metadata: { charge_id: 'ref-1', amount: 500, currency: 'MWK' },
  });

  await expect(new PaymentService().verifyPayment('ref-1')).resolves.toMatchObject({ verified: true });
  expect(tx.$queryRaw).toHaveBeenCalled();
  expect(tx.enrollment.createMany).toHaveBeenCalled();
  expect(tx.transaction.update).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ status: 'COMPLETED', courseId: 'course-1' }),
  }));
});

it('completes manual course payments in the same enrolment transaction', async () => {
  tx.transaction.findUnique.mockResolvedValue({
    ...transaction, paymentMethod: 'MANUAL_PAYMENT', metadata: { proofFileKey: 'receipt.pdf' },
  });
  await new PaymentService().completeManualCoursePayment('txn-1');
  expect(tx.enrollment.createMany).toHaveBeenCalled();
  expect(tx.transaction.update).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ status: 'COMPLETED', courseId: 'course-1' }),
  }));
});

it('does not repeat enrolment or earnings for an already completed transaction', async () => {
  tx.transaction.findUnique.mockResolvedValue({ ...transaction, status: 'COMPLETED', paymentMethod: 'MANUAL_PAYMENT' });
  await new PaymentService().completeManualCoursePayment('txn-1');
  expect(tx.enrollment.createMany).not.toHaveBeenCalled();
  expect(tx.instructor.update).not.toHaveBeenCalled();
});

it('does not auto-verify a manual course payment', async () => {
  jest.mocked(prisma.transaction.findUnique).mockResolvedValue({
    ...transaction, paymentMethod: 'MANUAL_PAYMENT',
  } as never);
  await expect(new PaymentService().verifyPayment('ref-1')).rejects.toThrow('administrator review');
  expect(tx.enrollment.createMany).not.toHaveBeenCalled();
});

it('does not match an unrelated transaction when webhook trans_id is missing', async () => {
  jest.mocked(prisma.transaction.findFirst).mockResolvedValue(null);
  await new PaymentService().handleWebhook('PAYCHANGU', { data: { charge_id: 'charge-1', status: 'success' } });
  expect(prisma.transaction.findFirst).toHaveBeenCalledWith({
    where: { OR: [{ providerRef: 'charge-1' }, { reference: 'charge-1' }] },
  });
});
