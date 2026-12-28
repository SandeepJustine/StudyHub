import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getSession, signIn } from 'next-auth/react';
import LoginPage from '@/app/(auth)/auth/login/page';
import RegisterPage from '@/app/(auth)/auth/register/page';

const push = jest.fn();
const refresh = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
jest.mock('next-auth/react', () => ({ signIn: jest.fn(), getSession: jest.fn() }));
jest.mock('@/components/ui/recaptcha', () => ({ Recaptcha: () => null, isRecaptchaClientEnabled: () => false }));

beforeEach(() => {
  jest.resetAllMocks();
  window.history.replaceState({}, '', '/auth/login?callbackUrl=%2Fstudent%2Fcourses%2Fcourse-1');
});

it('returns a student to the shared course after signing in', async () => {
  jest.mocked(signIn).mockResolvedValue({ ok: true, error: undefined } as never);
  jest.mocked(getSession).mockResolvedValue({ user: { role: 'STUDENT' } } as never);
  render(<LoginPage />);
  expect(screen.getByRole('link', { name: 'Create free account' })).toHaveAttribute(
    'href', '/auth/register?role=student&callbackUrl=%2Fstudent%2Fcourses%2Fcourse-1'
  );
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'student@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/student/courses/course-1'));
});

it('does not send a non-student to the student course after signing in', async () => {
  jest.mocked(signIn).mockResolvedValue({ ok: true, error: undefined } as never);
  jest.mocked(getSession).mockResolvedValue({ user: { role: 'INSTRUCTOR' } } as never);
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'teacher@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/instructor/dashboard'));
});

it('preserves the course when switching from registration to login', () => {
  window.history.replaceState({}, '', '/auth/register?role=student&callbackUrl=%2Fstudent%2Fcourses%2Fcourse-1');
  render(<RegisterPage />);
  expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute(
    'href', '/auth/login?callbackUrl=%2Fstudent%2Fcourses%2Fcourse-1'
  );
});
