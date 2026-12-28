import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import prisma from '@/lib/utils/prisma';

export const dynamic = 'force-dynamic';
const privateHeaders = { 'Cache-Control': 'private, no-store' };

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const student = await prisma.student.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!student) return NextResponse.json({ error: 'Student profile not found' }, { status: 404 });

    const enrollment = await prisma.enrollment.findFirst({
      where: { studentId: student.id, completedAt: null },
      orderBy: [{ lastAccessedAt: { sort: 'desc', nulls: 'last' } }, { enrolledAt: 'desc' }],
      select: {
        progress: true,
        completedModules: true,
        course: {
          select: {
            id: true,
            title: true,
            subject: true,
            examBoard: true,
            instructor: { select: { user: { select: { fullName: true } } } },
            modules: { select: { id: true } },
          },
        },
      },
    });

    if (!enrollment) return NextResponse.json({ success: true, data: { course: null } }, { headers: privateHeaders });

    const moduleIds = new Set(enrollment.course.modules.map((module) => module.id));
    const completedModules = new Set(enrollment.completedModules.filter((id) => moduleIds.has(id))).size;
    return NextResponse.json({
      success: true,
      data: {
        course: {
          id: enrollment.course.id,
          title: enrollment.course.title,
          subject: enrollment.course.subject,
          examBoard: enrollment.course.examBoard,
          instructor: enrollment.course.instructor.user.fullName,
          progress: enrollment.progress,
          completedModules,
          totalModules: moduleIds.size,
        },
      },
    }, { headers: privateHeaders });
  } catch (error) {
    console.error('Student dashboard error:', error);
    return NextResponse.json({ error: 'Failed to load dashboard' }, { status: 500 });
  }
}
