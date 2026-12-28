import { courseService } from '@/lib/courses/course-service';
import prisma from '@/lib/utils/prisma';

jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true, default: { enrollment: { findFirst: jest.fn() } },
}));
jest.mock('@/lib/billing/feature-gating', () => ({ featureGating: {} }));
jest.mock('@/lib/payments/payment-service', () => ({ PaymentService: jest.fn() }));

afterEach(() => jest.restoreAllMocks());

it('rejects a changed price before creating a payment', async () => {
  jest.spyOn(courseService, 'getCourseById').mockResolvedValue({ status: 'APPROVED', price: 600 } as never);
  await expect(courseService.enrollStudent('student-1', 'course-1', 'AIRTEL_MONEY', '0991234567', undefined, undefined, 500))
    .rejects.toThrow('price changed');
  expect(prisma.enrollment.findFirst).not.toHaveBeenCalled();
});
