import { GET as list, POST as create } from '@/app/api/courses/[courseId]/discussions/route';
import { GET as read, POST as reply } from '@/app/api/courses/[courseId]/discussions/[discussionId]/route';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import prisma from '@/lib/utils/prisma';
import type { NextRequest } from 'next/server';

jest.mock('@/lib/auth/with-auth', () => ({ getCurrentUserFromRequest: jest.fn() }));
jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: {
    course: { findFirst: jest.fn() },
    courseDiscussion: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn() },
    courseDiscussionReply: { findMany: jest.fn(), create: jest.fn() },
  },
}));
jest.mock('next/server', () => ({
  NextResponse: class {
    constructor(public body: unknown, public status: number, public headers?: HeadersInit) {}
    static json(body: unknown, init?: ResponseInit) {
      return new this(body, init?.status || 200, init?.headers);
    }
  },
}));

const courseContext = { params: Promise.resolve({ courseId: 'course-1' }) };
const threadContext = { params: Promise.resolve({ courseId: 'course-1', discussionId: 'thread-1' }) };
const request = (body?: unknown) => ({
  url: 'https://example.test/api/courses/course-1/discussions',
  json: async () => body,
}) as NextRequest;

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getCurrentUserFromRequest).mockResolvedValue({ id: 'user-1', role: 'STUDENT' } as never);
  jest.mocked(prisma.course.findFirst).mockResolvedValue({ id: 'course-1' } as never);
  jest.mocked(prisma.courseDiscussion.findMany).mockResolvedValue([]);
  jest.mocked(prisma.courseDiscussion.findFirst).mockResolvedValue({ id: 'thread-1' } as never);
  jest.mocked(prisma.courseDiscussionReply.findMany).mockResolvedValue([]);
});

it('rejects unauthenticated, unrelated and non-enrolled users before reading or writing', async () => {
  jest.mocked(getCurrentUserFromRequest).mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id: 'admin', role: 'PLATFORM_ADMIN' } as never);
  expect(await list(request(), courseContext)).toMatchObject({ status: 401 });
  expect(await create(request({ title: 'Topic', content: 'Message' }), courseContext)).toMatchObject({ status: 403 });
  jest.mocked(prisma.course.findFirst).mockResolvedValueOnce(null);
  expect(await reply(request({ content: 'Message' }), threadContext)).toMatchObject({ status: 403 });
  expect(prisma.courseDiscussion.findMany).not.toHaveBeenCalled();
  expect(prisma.courseDiscussion.create).not.toHaveBeenCalled();
  expect(prisma.courseDiscussionReply.create).not.toHaveBeenCalled();
});

it('checks enrolment for students and ownership for instructors', async () => {
  expect(await list(request(), courseContext)).toMatchObject({ status: 200 });
  expect(prisma.course.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
    where: { id: 'course-1', status: 'APPROVED', enrollments: { some: { student: { userId: 'user-1' } } } },
  }));
  jest.mocked(getCurrentUserFromRequest).mockResolvedValue({ id: 'teacher-1', role: 'INSTRUCTOR' } as never);
  expect(await list(request(), courseContext)).toMatchObject({ status: 200 });
  expect(prisma.course.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
    where: { id: 'course-1', status: 'APPROVED', instructor: { userId: 'teacher-1' } },
  }));
  jest.mocked(prisma.course.findFirst).mockResolvedValue(null);
  expect(await list(request(), courseContext)).toMatchObject({ status: 403 });
});

it('prevents reading or replying to a thread from another course', async () => {
  jest.mocked(prisma.courseDiscussion.findFirst).mockResolvedValue(null);
  expect(await read(request(), threadContext)).toMatchObject({ status: 404 });
  expect(await reply(request({ content: 'Message' }), threadContext)).toMatchObject({ status: 404 });
  expect(prisma.courseDiscussion.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: 'thread-1', courseId: 'course-1' },
  }));
  expect(prisma.courseDiscussionReply.findMany).not.toHaveBeenCalled();
  expect(prisma.courseDiscussionReply.create).not.toHaveBeenCalled();
});

it('validates input and saves posts under the authenticated author', async () => {
  expect(await create(request({ title: ' ', content: 'hello' }), courseContext)).toMatchObject({ status: 400 });
  expect(await reply(request({ content: ' ' }), threadContext)).toMatchObject({ status: 400 });
  jest.mocked(prisma.courseDiscussion.create).mockResolvedValue({ id: 'thread-1' } as never);
  jest.mocked(prisma.courseDiscussionReply.create).mockResolvedValue({ id: 'reply-1' } as never);
  expect(await create(request({ title: ' Topic ', content: ' Message ', authorId: 'other' }), courseContext)).toMatchObject({ status: 201 });
  expect(prisma.courseDiscussion.create).toHaveBeenCalledWith(expect.objectContaining({
    data: { courseId: 'course-1', authorId: 'user-1', title: 'Topic', content: 'Message' },
  }));
  expect(await reply(request({ content: ' Reply ', authorId: 'other' }), threadContext)).toMatchObject({ status: 201 });
  expect(prisma.courseDiscussionReply.create).toHaveBeenCalledWith(expect.objectContaining({
    data: { discussionId: 'thread-1', authorId: 'user-1', content: 'Reply' },
  }));
});
