import { render, screen, within } from '@testing-library/react';
import { getServerSession } from 'next-auth';
import InstructorCoursesPage from '@/app/(instructor)/instructor/courses/page';
import { instructorService } from '@/lib/instructor/instructor-service';
import { courseService } from '@/lib/courses/course-service';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth/auth-options', () => ({ authOptions: {} }));
jest.mock('@/lib/instructor/instructor-service', () => ({ instructorService: { resolveByUserId: jest.fn() } }));
jest.mock('@/lib/courses/course-service', () => ({ courseService: { getInstructorCourses: jest.fn() } }));

it('provides working previews and only enables sharing for published courses', async () => {
  jest.mocked(getServerSession).mockResolvedValue({ user: { id: 'user-1', role: 'INSTRUCTOR' } } as never);
  jest.mocked(instructorService.resolveByUserId).mockResolvedValue({ id: 'teacher-1' } as never);
  jest.mocked(courseService.getInstructorCourses).mockResolvedValue({
    courses: [
      { id: 'draft-1', title: 'Draft course', status: 'DRAFT', price: 0 },
      { id: 'live-1', title: 'Published course', status: 'APPROVED', price: 0 },
    ],
    pagination: { totalPages: 1 },
  } as never);
  render(await InstructorCoursesPage({ searchParams: Promise.resolve({}) }));
  const previews = screen.getAllByRole('link', { name: 'Preview' });
  expect(previews[0]).toHaveAttribute('href', '/courses/draft-1?preview=1');
  expect(previews[1]).toHaveAttribute('href', '/courses/live-1?preview=1');
  const draft = screen.getByText('Draft course').closest('div[class*="p-6"]');
  const live = screen.getByText('Published course').closest('div[class*="p-6"]');
  if (!(draft instanceof HTMLElement) || !(live instanceof HTMLElement)) throw new Error('Course cards not found');
  expect(within(draft).getByRole('button', { name: 'Share' })).toBeDisabled();
  expect(within(live).getByRole('button', { name: 'Share' })).toBeEnabled();
});
