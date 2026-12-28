import middleware from '@/middleware';

jest.mock('next-auth/middleware', () => ({ withAuth: (handler: unknown) => handler }));
jest.mock('next/server', () => ({
  NextResponse: {
    next: () => 'allowed',
    redirect: (url: URL) => `redirect:${url.pathname}`,
  },
}));

it('allows signed-in users to open public course links without relaxing protected routes', () => {
  const request = (pathname: string) => ({
    nextauth: { token: { role: 'INSTRUCTOR' } },
    nextUrl: { pathname },
    url: `https://studyhub.example${pathname}`,
  });
  expect(middleware(request('/courses/course-1') as never, {} as never)).toBe('allowed');
  expect(middleware(request('/student/courses/course-1') as never, {} as never)).toBe('redirect:/instructor');
});
