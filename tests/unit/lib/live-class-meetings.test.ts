import { getServerSession } from 'next-auth';
import prisma from '@/lib/utils/prisma';
import { instructorService } from '@/lib/instructor/instructor-service';
import { getMeetingLink, validateMeetingLink } from '@/lib/live-classes/meeting-link';
import { GET as listClasses, POST as createClass } from '@/app/api/live-classes/route';
import { POST as createInstructorClass } from '@/app/api/instructor/live-classes/route';
import { PUT as updateInstructorClass } from '@/app/api/instructor/live-classes/[classId]/route';
import StartLiveClassPage from '@/app/(instructor)/instructor/live-classes/[classId]/start/page';
import JoinLiveClassPage from '@/app/(student)/student/live-classes/[classId]/join/page';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth/auth-options', () => ({ authOptions: {} }));
jest.mock('next/navigation', () => ({ redirect: jest.fn() }));
jest.mock('@/components/live-classes/live-class-starter', () => ({ LiveClassStarter: () => null }));
jest.mock('@/components/live-classes/live-class-joiner', () => ({ LiveClassJoiner: () => null }));
jest.mock('@/lib/instructor/instructor-service', () => ({
  instructorService: { resolveByUserId: jest.fn() },
}));
jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: {
    instructor: { findFirst: jest.fn() },
    liveClass: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), count: jest.fn(), update: jest.fn() },
  },
}));
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) => ({ body, status: init?.status || 200 }),
  },
}));

const request = (body: unknown) => ({ json: async () => body }) as Request;
const context = { params: Promise.resolve({ classId: 'class-1' }) };
const base = { title: 'Maths', scheduledAt: '2027-01-01T10:00:00Z', duration: 60 };

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getServerSession).mockResolvedValue({ user: { id: 'user-1', role: 'INSTRUCTOR' } } as never);
  jest.mocked(prisma.instructor.findFirst).mockResolvedValue({ id: 'instructor-1' } as never);
  jest.mocked(instructorService.resolveByUserId).mockResolvedValue({ id: 'instructor-1' } as never);
  jest.mocked(prisma.liveClass.create).mockResolvedValue({ id: 'class-1' } as never);
});

it('preserves the complete invitation URL and uses the same default Jitsi room', () => {
  const teams = 'https://teams.microsoft.com/l/meetup-join/room?context=hello%2Fworld';
  expect(validateMeetingLink(` ${teams} `, 'teams')).toBe(teams);
  expect(getMeetingLink('class-1', teams)).toBe(teams);
  const previous = process.env.NEXT_PUBLIC_JITSI_DOMAIN;
  process.env.NEXT_PUBLIC_JITSI_DOMAIN = 'jitsi.example.com';
  expect(getMeetingLink('class-1', null)).toBe('https://jitsi.example.com/studyhub-class-class-1');
  if (previous === undefined) delete process.env.NEXT_PUBLIC_JITSI_DOMAIN;
  else process.env.NEXT_PUBLIC_JITSI_DOMAIN = previous;
  expect(validateMeetingLink('https://meet.google.com/abc-defg-hij', 'google-meet')).toBe('https://meet.google.com/abc-defg-hij');
});

it.each([
  ['google-meet', 'https://meet.google.com.evil.example/abc'],
  ['teams', 'https://example.com/meeting'],
  ['other', 'javascript:alert(1)'],
  ['other', 'https://user:password@example.com/meeting'],
  ['other', ''],
  ['jitsi', 'https://meet.google.com/abc'],
])('rejects invalid %s links', (provider, link) => {
  expect(() => validateMeetingLink(link, provider)).toThrow();
});

it.each([createClass, createInstructorClass])('validates and stores provider links in each create endpoint', async (create) => {
  expect(await create(request({ ...base, meetingProvider: 'google-meet', meetingLink: 'https://example.com' })))
    .toMatchObject({ status: 400 });
  expect(prisma.liveClass.create).not.toHaveBeenCalled();
  const link = 'https://meet.google.com/abc-defg-hij';
  expect(await create(request({ ...base, meetingProvider: 'google-meet', meetingLink: link })))
    .toMatchObject({ status: 201 });
  expect(prisma.liveClass.create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ meetingLink: link, instructorId: 'instructor-1' }),
  }));
});

it('only updates owned classes and rejects unsafe replacement links', async () => {
  jest.mocked(prisma.liveClass.findFirst).mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'class-1' } as never);
  expect(await updateInstructorClass(request({ meetingLink: 'https://example.com' }), context)).toMatchObject({ status: 404 });
  expect(await updateInstructorClass(request({ meetingLink: 'http://example.com' }), context)).toMatchObject({ status: 400 });
  expect(prisma.liveClass.findFirst).toHaveBeenLastCalledWith({
    where: { id: 'class-1', instructorId: 'instructor-1' }, select: { id: true },
  });
  expect(prisma.liveClass.update).not.toHaveBeenCalled();
});

it('returns the configured Jitsi URL in the student API without changing the saved provider link', async () => {
  const previous = process.env.NEXT_PUBLIC_JITSI_DOMAIN;
  process.env.NEXT_PUBLIC_JITSI_DOMAIN = 'jitsi.example.com';
  jest.mocked(prisma.liveClass.findMany).mockResolvedValue([{ id: 'class-1', meetingLink: null }] as never);
  jest.mocked(prisma.liveClass.count).mockResolvedValue(1);
  try {
    expect(await listClasses({ url: 'https://example.com/api/live-classes' } as Request)).toMatchObject({
      status: 200,
      body: { data: [{ id: 'class-1', meetingLink: null, joinUrl: 'https://jitsi.example.com/studyhub-class-class-1' }] },
    });
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_JITSI_DOMAIN;
    else process.env.NEXT_PUBLIC_JITSI_DOMAIN = previous;
  }
});

it('starts only the instructor’s own class and gives students the identical invitation', async () => {
  const link = 'https://meet.google.com/abc-defg-hij';
  const liveClass = { id: 'class-1', title: 'Maths', status: 'scheduled', meetingLink: link };
  jest.mocked(prisma.liveClass.findFirst).mockResolvedValue(liveClass as never);
  jest.mocked(prisma.liveClass.update).mockResolvedValue({ ...liveClass, status: 'live' } as never);
  expect(await StartLiveClassPage(context)).toMatchObject({ props: { meetingLink: link, external: true } });
  expect(prisma.liveClass.findFirst).toHaveBeenCalledWith({
    where: { id: 'class-1', instructor: { userId: 'user-1' } },
  });
  jest.mocked(getServerSession).mockResolvedValue({ user: { id: 'student-1', role: 'STUDENT' } } as never);
  jest.mocked(prisma.liveClass.findUnique).mockResolvedValue({ ...liveClass, status: 'live' } as never);
  expect(await JoinLiveClassPage(context)).toMatchObject({ props: { meetingLink: link, external: true } });
});

it('does not start a class that does not belong to the instructor', async () => {
  jest.mocked(prisma.liveClass.findFirst).mockResolvedValue(null);
  await StartLiveClassPage(context);
  expect(prisma.liveClass.update).not.toHaveBeenCalled();
});
