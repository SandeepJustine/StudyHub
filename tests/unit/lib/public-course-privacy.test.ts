import { GET } from '@/app/api/courses/[courseId]/route';
import { courseService } from '@/lib/courses/course-service';

jest.mock('@/lib/courses/course-service', () => ({ courseService: { getCourseById: jest.fn() } }));
jest.mock('@/lib/auth/auth-options', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('next/server', () => ({
  NextResponse: { json: (body: unknown, init?: ResponseInit) => ({ body, status: init?.status || 200 }) },
}));

const params = { params: Promise.resolve({ courseId: 'course-1' }) };

it('returns public module metadata without protected content or quiz answers', async () => {
  jest.mocked(courseService.getCourseById).mockResolvedValue({
    id: 'course-1', title: 'Course', status: 'APPROVED',
    instructor: {
      id: 'instructor-1', bankDetails: 'private-financial-data',
      user: { id: 'user-1', fullName: 'Teacher', passwordHash: 'private-hash' },
    },
    modules: [{
      id: 'module-1', title: 'Lesson', description: null, contentType: 'VIDEO',
      duration: 60, isPreview: false, order: 0,
      contentUrl: 'protected-content', contentData: { text: 'protected-content' }, quiz: { questions: ['private'] },
    }],
  } as never);
  const result = await GET({} as Request, params);
  expect(result).toMatchObject({
    status: 200,
    body: { success: true, data: { modules: [{
      id: 'module-1', title: 'Lesson', contentType: 'VIDEO', isPreview: false,
    }] } },
  });
  const body = JSON.stringify(result);
  expect(body).not.toContain('protected-content');
  expect(body).not.toContain('private');
});

it('does not expose unpublished courses', async () => {
  jest.mocked(courseService.getCourseById).mockResolvedValue({ status: 'DRAFT' } as never);
  expect(await GET({} as Request, params)).toMatchObject({ status: 404 });
});
