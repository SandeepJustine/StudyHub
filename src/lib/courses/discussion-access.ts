import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import prisma from '@/lib/utils/prisma';

export async function authorizeCourseDiscussions(req: NextRequest, courseId: string) {
  const user = await getCurrentUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.role !== 'STUDENT' && user.role !== 'INSTRUCTOR') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const course = await prisma.course.findFirst({
    where: {
      id: courseId,
      status: 'APPROVED',
      ...(user.role === 'STUDENT'
        ? { enrollments: { some: { student: { userId: user.id } } } }
        : { instructor: { userId: user.id } }),
    },
    select: { id: true },
  });
  if (!course) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return { userId: user.id };
}

export function discussionPage(req: NextRequest): number | null {
  const value = new URL(req.url).searchParams.get('page');
  if (value === null) return 1;
  if (!/^[1-9]\d*$/.test(value)) return null;
  const page = Number(value);
  return Number.isSafeInteger(page) && page <= 10000 ? page : null;
}
