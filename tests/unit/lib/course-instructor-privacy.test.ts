import { courseService } from '@/lib/courses/course-service';
import prisma from '@/lib/utils/prisma';

jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: { course: { findUnique: jest.fn() } },
}));
jest.mock('@/lib/billing/feature-gating', () => ({ featureGating: {} }));
jest.mock('@/lib/payments/payment-service', () => ({ PaymentService: jest.fn() }));

it('selects only public instructor user fields for course details', async () => {
  jest.mocked(prisma.course.findUnique).mockResolvedValue({ id: 'course-1' } as never);

  await courseService.getCourseById('course-1');

  expect(prisma.course.findUnique).toHaveBeenCalledWith(expect.objectContaining({
    include: expect.objectContaining({
      instructor: { select: {
        id: true, userId: true, bio: true, expertise: true, isVerified: true,
        coursesCount: true, studentsCount: true, rating: true,
        user: { select: { id: true, fullName: true, avatar: true } },
      } },
    }),
  }));
});
