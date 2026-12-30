import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import prisma from '@/lib/utils/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  try {
    const user = await getCurrentUserFromRequest(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { courseId, lessonId } = await params;
    const lesson = await prisma.courseModule.findFirst({
      where: { id: lessonId, courseId, course: { status: 'APPROVED' } },
      select: {
        id: true, title: true, description: true, contentType: true,
        contentUrl: true, contentData: true, embedCode: true, thumbnailUrl: true,
        duration: true, isPreview: true,
      },
    });
    if (!lesson) return NextResponse.json({ error: 'Lesson not found' }, { status: 404 });

    const student = await prisma.student.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!student) return NextResponse.json({ error: 'Student profile not found' }, { status: 404 });
    const enrollment = await prisma.enrollment.findFirst({
      where: { studentId: student.id, courseId },
      select: { completedModules: true },
    });
    if (!enrollment && !lesson.isPreview) {
      return NextResponse.json({ error: 'Enrolment required' }, { status: 403 });
    }

    const interactive = lesson.contentType === 'QUIZ' || lesson.contentType === 'ASSIGNMENT';
    return NextResponse.json({
      success: true,
      data: {
        id: lesson.id,
        title: lesson.title,
        description: lesson.description,
        contentType: lesson.contentType,
        contentUrl: interactive ? null : lesson.contentUrl,
        contentData: interactive ? null : lesson.contentData,
        embedCode: interactive ? null : lesson.embedCode,
        thumbnailUrl: interactive ? null : lesson.thumbnailUrl,
        duration: lesson.duration,
        isPreview: lesson.isPreview,
        enrolled: Boolean(enrollment),
        completed: enrollment?.completedModules.includes(lesson.id) ?? false,
      },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Student lesson error:', error);
    return NextResponse.json({ error: 'Failed to load lesson' }, { status: 500 });
  }
}
