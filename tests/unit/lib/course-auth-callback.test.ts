import { getCourseAuthCallback } from '@/lib/courses/course-auth-callback';

it('accepts a student course callback and rejects external or unrelated redirects', () => {
  expect(getCourseAuthCallback('?callbackUrl=%2Fstudent%2Fcourses%2Fcourse-1')).toBe('/student/courses/course-1');
  for (const callback of [
    'https://example.com', '//example.com', '/student/courses/../dashboard',
    '/student/courses/course-1?next=https://example.com', '/admin',
  ]) {
    expect(getCourseAuthCallback(`?callbackUrl=${encodeURIComponent(callback)}`)).toBeNull();
  }
});
