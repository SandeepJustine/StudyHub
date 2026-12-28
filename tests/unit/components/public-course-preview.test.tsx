import { render, screen } from '@testing-library/react';
import { getServerSession } from 'next-auth';
import CourseDetailPage from '@/app/(public)/courses/[courseId]/page';
import prisma from '@/lib/utils/prisma';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth/auth-options', () => ({ authOptions: {} }));
jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true, default: { course: { findUnique: jest.fn() } },
}));
jest.mock('@/app/(public)/courses/[courseId]/course-details-client', () => ({
  PublicCourseDetails: ({ shareEnabled }: { shareEnabled: boolean }) => (
    <div>{shareEnabled ? 'Shareable course' : 'Private preview'}</div>
  ),
}));

const params = Promise.resolve({ courseId: 'course-1' });
const draft = {
  id: 'course-1', status: 'DRAFT', title: 'Draft', price: 0,
  instructor: { id: 'instructor-1', user: { fullName: 'Teacher' } },
  modules: [], reviews: [], _count: { reviews: 0, enrollments: 0, modules: 0 },
};

beforeEach(() => jest.resetAllMocks());

it('restricts unpublished previews to the owning instructor and disables sharing', async () => {
  jest.mocked(getServerSession).mockResolvedValue({ user: { id: 'teacher-1', role: 'INSTRUCTOR' } } as never);
  jest.mocked(prisma.course.findUnique).mockResolvedValue(draft as never);
  render(await CourseDetailPage({ params, searchParams: Promise.resolve({ preview: '1' }) }));
  expect(prisma.course.findUnique).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: 'course-1', OR: [{ status: 'APPROVED' }, { instructor: { userId: 'teacher-1' } }] },
  }));
  expect(screen.getByText('Private preview')).toBeInTheDocument();
  expect(screen.getByText(/this course is not published/)).toBeInTheDocument();
});

it.each([null, { user: { id: 'student-1', role: 'STUDENT' } }])(
  'does not let guests or students request unpublished previews',
  async (session) => {
    jest.mocked(getServerSession).mockResolvedValue(session as never);
    jest.mocked(prisma.course.findUnique).mockResolvedValue(null);
    render(await CourseDetailPage({ params, searchParams: Promise.resolve({ preview: '1' }) }));
    expect(prisma.course.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'course-1', status: 'APPROVED' },
    }));
    expect(screen.getByText('Course Not Found')).toBeInTheDocument();
  }
);
