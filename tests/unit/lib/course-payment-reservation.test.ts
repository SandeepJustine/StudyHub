import { reserveCoursePayment } from '@/lib/courses/payment-reservation';
import prisma from '@/lib/utils/prisma';

jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: {
    $transaction: jest.fn(),
  },
}));

const tx = {
  $queryRaw: jest.fn(),
  course: { findUnique: jest.fn() },
  student: { findUnique: jest.fn() },
  enrollment: { findFirst: jest.fn() },
  transaction: { findFirst: jest.fn(), create: jest.fn() },
};
const payment = {
  userId: 'user-1', courseId: 'course-1', amount: 500, currency: 'MWK',
  paymentMethod: 'AIRTEL_MONEY' as const, status: 'PENDING' as const, reference: 'ref-1',
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(prisma.$transaction).mockImplementation((async (callback: (client: typeof tx) => unknown) => callback(tx)) as never);
  tx.course.findUnique.mockResolvedValue({ price: 500, status: 'APPROVED', instructorId: 'instructor-1' });
  tx.student.findUnique.mockResolvedValue({ id: 'student-1' });
  tx.enrollment.findFirst.mockResolvedValue(null);
  tx.transaction.findFirst.mockResolvedValue(null);
  tx.transaction.create.mockResolvedValue({ id: 'transaction-1' });
});

it('locks and reserves a payment with the server course price', async () => {
  await expect(reserveCoursePayment('user-1', 'course-1', payment)).resolves.toEqual({ id: 'transaction-1' });
  expect(tx.$queryRaw).toHaveBeenCalled();
  expect(tx.transaction.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ status: { in: ['PENDING', 'COMPLETED'] } }),
  }));
  expect(tx.transaction.create).toHaveBeenCalledWith({ data: { ...payment, instructorId: 'instructor-1' } });
});

it('blocks underpayment and existing or legacy pending payments', async () => {
  await expect(reserveCoursePayment('user-1', 'course-1', { ...payment, amount: 1 })).rejects.toThrow('price');
  tx.transaction.findFirst.mockResolvedValue({ status: 'PENDING' });
  await expect(reserveCoursePayment('user-1', 'course-1', payment)).rejects.toThrow('already pending');
  expect(tx.transaction.create).not.toHaveBeenCalled();
});
