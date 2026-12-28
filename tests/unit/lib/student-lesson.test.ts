import { GET } from '@/app/api/student/courses/[courseId]/lessons/[lessonId]/route';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import prisma from '@/lib/utils/prisma';
import type { NextRequest } from 'next/server';

jest.mock('@/lib/auth/with-auth', () => ({ getCurrentUserFromRequest: jest.fn() }));
jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: {
    student: { findUnique: jest.fn() },
    enrollment: { findFirst: jest.fn() },
    courseModule: { findFirst: jest.fn() },
  },
}));
jest.mock('next/server', () => ({
  NextResponse: { json: (body: unknown, init?: ResponseInit) => ({ body, status: init?.status || 200 }) },
}));

const request = {} as NextRequest;
const context = { params: Promise.resolve({ courseId: 'course-1', lessonId: 'lesson-1' }) };
const lesson = {
  id: 'lesson-1', title: 'Lesson', description: null, contentType: 'TEXT',
  contentUrl: null, contentData: { content: 'Lesson text' }, duration: null, isPreview: false,
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getCurrentUserFromRequest).mockResolvedValue({ id: 'user-1', role: 'STUDENT' } as never);
  jest.mocked(prisma.courseModule.findFirst).mockResolvedValue(lesson as never);
  jest.mocked(prisma.student.findUnique).mockResolvedValue({ id: 'student-1' } as never);
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValue({ completedModules: ['lesson-1'] } as never);
});

it('requires a student session and scopes lessons to their course', async () => {
  jest.mocked(getCurrentUserFromRequest).mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id: 'admin', role: 'PLATFORM_ADMIN' } as never);
  expect(await GET(request, context)).toMatchObject({ status: 401 });
  expect(await GET(request, context)).toMatchObject({ status: 403 });
  jest.mocked(prisma.courseModule.findFirst).mockResolvedValueOnce(null);
  expect(await GET(request, context)).toMatchObject({ status: 404 });
  expect(prisma.courseModule.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: 'lesson-1', courseId: 'course-1', course: { status: 'APPROVED' } },
  }));
});

it('returns content only for an enrolled student or a preview', async () => {
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValueOnce(null);
  expect(await GET(request, context)).toMatchObject({ status: 403 });
  expect(await GET(request, context)).toMatchObject({
    status: 200, body: { data: { contentData: { content: 'Lesson text' }, enrolled: true, completed: true } },
  });
  jest.mocked(prisma.courseModule.findFirst).mockResolvedValueOnce({ ...lesson, isPreview: true } as never);
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValueOnce(null);
  expect(await GET(request, context)).toMatchObject({ status: 200, body: { data: { enrolled: false } } });
});

it('does not disclose quiz content through the lesson endpoint', async () => {
  jest.mocked(prisma.courseModule.findFirst).mockResolvedValue({
    ...lesson, contentType: 'QUIZ', contentData: { answer: 'private' }, contentUrl: 'private',
  } as never);
  expect(await GET(request, context)).toMatchObject({
    status: 200, body: { data: { contentData: null, contentUrl: null } },
  });
});
