import { GET } from '@/app/api/student/dashboard/route';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import prisma from '@/lib/utils/prisma';
import type { NextRequest } from 'next/server';

jest.mock('@/lib/auth/with-auth', () => ({ getCurrentUserFromRequest: jest.fn() }));
jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: { student: { findUnique: jest.fn() }, enrollment: { findFirst: jest.fn() } },
}));
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) => ({ body, status: init?.status || 200, headers: init?.headers }),
  },
}));

const request = {} as NextRequest;

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getCurrentUserFromRequest).mockResolvedValue({ id: 'user-1', role: 'STUDENT' } as never);
  jest.mocked(prisma.student.findUnique).mockResolvedValue({ id: 'student-1' } as never);
});

it('rejects unauthenticated and non-student requests', async () => {
  jest.mocked(getCurrentUserFromRequest).mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id: 'admin', role: 'PLATFORM_ADMIN' } as never);
  expect(await GET(request)).toMatchObject({ status: 401 });
  expect(await GET(request)).toMatchObject({ status: 403 });
  expect(prisma.student.findUnique).not.toHaveBeenCalled();
});

it('scopes the most recent unfinished course to the signed-in student', async () => {
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValue({
    progress: 50,
    completedModules: ['module-1', 'module-1', 'deleted-module'],
    course: {
      id: 'course-1', title: 'Algebra', subject: 'Mathematics', examBoard: 'MSCE',
      instructor: { user: { fullName: 'Teacher' } },
      modules: [{ id: 'module-1' }, { id: 'module-2' }],
    },
  } as never);
  const result = await GET(request);
  expect(prisma.student.findUnique).toHaveBeenCalledWith({ where: { userId: 'user-1' }, select: { id: true } });
  expect(prisma.enrollment.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { studentId: 'student-1', completedAt: null },
    orderBy: [{ lastAccessedAt: { sort: 'desc', nulls: 'last' } }, { enrolledAt: 'desc' }],
  }));
  expect(result).toMatchObject({
    status: 200, headers: { 'Cache-Control': 'private, no-store' },
    body: { success: true, data: { course: {
      id: 'course-1', title: 'Algebra', progress: 50, instructor: 'Teacher', completedModules: 1, totalModules: 2,
    } } },
  });
});

it('distinguishes no active courses from a missing student profile', async () => {
  jest.mocked(prisma.enrollment.findFirst).mockResolvedValue(null);
  expect(await GET(request)).toMatchObject({ status: 200, body: { data: { course: null } } });
  jest.mocked(prisma.student.findUnique).mockResolvedValue(null);
  expect(await GET(request)).toMatchObject({ status: 404 });
});

it('reports database failures instead of returning an empty dashboard', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.mocked(prisma.enrollment.findFirst).mockRejectedValue(new Error('database unavailable'));
  expect(await GET(request)).toMatchObject({ status: 500, body: { error: 'Failed to load dashboard' } });
});
