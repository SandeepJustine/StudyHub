import { fireEvent, render, screen } from '@testing-library/react';
import { PublicCourseDetails } from '@/app/(public)/courses/[courseId]/course-details-client';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('@/components/features/course/course-details', () => ({
  CourseDetails: ({ onEnroll }: { onEnroll: () => void }) => <button onClick={onEnroll}>Enroll</button>,
}));

const course = {
  id: 'course-1', title: 'Course', subject: 'Science', price: 0, rating: 0, reviewsCount: 0,
  studentsCount: 0, duration: 0, modulesCount: 0, language: 'en', modules: [],
  instructor: { id: 'instructor-1', user: { fullName: 'Teacher' }, rating: 0, studentsCount: 0, coursesCount: 0 },
};

beforeEach(() => push.mockClear());

it('sends signed-in students to the student enrollment page', () => {
  render(<PublicCourseDetails course={course} userRole="STUDENT" shareEnabled />);
  fireEvent.click(screen.getByRole('button', { name: 'Enroll' }));
  expect(push).toHaveBeenCalledWith('/student/courses/course-1');
});

it('preserves the course for a guest registering to enroll', () => {
  render(<PublicCourseDetails course={course} shareEnabled />);
  fireEvent.click(screen.getByRole('button', { name: 'Enroll' }));
  expect(push).toHaveBeenCalledWith('/auth/register?role=student&callbackUrl=%2Fstudent%2Fcourses%2Fcourse-1');
});

it('explains why a non-student account cannot enroll', () => {
  render(<PublicCourseDetails course={course} userRole="INSTRUCTOR" shareEnabled />);
  fireEvent.click(screen.getByRole('button', { name: 'Enroll' }));
  expect(screen.getByRole('status')).toHaveTextContent('Sign in with a student account');
  expect(push).not.toHaveBeenCalled();
});
