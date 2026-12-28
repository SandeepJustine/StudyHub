import { render, screen } from '@testing-library/react';
import { getServerSession } from 'next-auth';
import CourseLearningPage from '@/app/(student)/student/courses/[courseId]/learn/page';
import { prisma } from '@/lib/prisma';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth/auth-options', () => ({ authOptions: {} }));
jest.mock('@/lib/prisma', () => ({
  prisma: {
    student: { findUnique: jest.fn() },
    enrollment: { findFirst: jest.fn() },
    transaction: { findFirst: jest.fn() },
    course: { findUnique: jest.fn() },
    moduleProgress: { findUnique: jest.fn() },
  },
}));
jest.mock('@/app/(student)/student/courses/[courseId]/learn/content-viewer', () => ({
  __esModule: true,
  default: () => <div>Lesson viewer</div>,
}));

const pageProps = {
  params: Promise.resolve({ courseId: 'course-1' }),
  searchParams: Promise.resolve({}),
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getServerSession).mockResolvedValue({ user: { id: 'user-1', role: 'STUDENT' } } as never);
  jest.mocked(prisma.student.findUnique).mockResolvedValue({ id: 'student-1', userId: 'user-1' } as never);
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValue({ id: 'enrollment-1', course: { price: 0 } } as never);
  jest.mocked(prisma.course.findUnique).mockResolvedValue({ id: 'course-1', modules: [] } as never);
  jest.mocked(prisma.moduleProgress.findUnique).mockResolvedValue(null);
});

it('allows an enrolled student into a free course without a payment transaction', async () => {
  render(await CourseLearningPage(pageProps));
  expect(screen.getByText('Lesson viewer')).toBeInTheDocument();
  expect(prisma.transaction.findFirst).not.toHaveBeenCalled();
  expect(prisma.enrollment.findFirst).toHaveBeenCalledWith({
    where: { studentId: 'student-1', courseId: 'course-1' },
    include: { course: { select: { price: true } } },
  });
});

it('still requires enrollment for a free course', async () => {
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValue(null);
  render(await CourseLearningPage(pageProps));
  expect(screen.getByText('Not Enrolled')).toBeInTheDocument();
  expect(prisma.transaction.findFirst).not.toHaveBeenCalled();
});

it('continues to block paid courses with pending or missing payment', async () => {
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValue({ id: 'enrollment-1', course: { price: 500 } } as never);
  jest.mocked(prisma.transaction.findFirst).mockResolvedValueOnce(null).mockResolvedValueOnce({
    reference: 'pending-1', amount: 500, status: 'PENDING',
  } as never);
  const { unmount } = render(await CourseLearningPage(pageProps));
  expect(screen.getByText('Payment Pending')).toBeInTheDocument();
  expect(screen.getByText('pending-1')).toBeInTheDocument();
  expect(prisma.course.findUnique).not.toHaveBeenCalled();

  unmount();
  jest.mocked(prisma.transaction.findFirst).mockResolvedValue(null);
  render(await CourseLearningPage(pageProps));
  expect(screen.getByText(/No payment record found/)).toBeInTheDocument();
});

it('allows access to a paid course after completed payment', async () => {
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValue({ id: 'enrollment-1', course: { price: 500 } } as never);
  jest.mocked(prisma.transaction.findFirst).mockResolvedValue({ status: 'COMPLETED' } as never);
  render(await CourseLearningPage(pageProps));
  expect(screen.getByText('Lesson viewer')).toBeInTheDocument();
  expect(prisma.transaction.findFirst).toHaveBeenCalledWith({
    where: { courseId: 'course-1', userId: 'user-1', status: 'COMPLETED' },
    orderBy: { createdAt: 'desc' },
  });
});
