import { NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import prisma from '@/lib/utils/prisma';

export async function GET(req: Request) {
  try {
    const user = await getCurrentUserFromRequest(req as any);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const student = await prisma.student.findFirst({
      where: { userId: user.id },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            role: true,
          },
        },
        institution: {
          select: {
            id: true,
            name: true,
            tier: true,
          },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: 'Student profile not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        id: student.id,
        grade: student.grade,
        examBoard: student.examBoard,
        subjects: student.subjects,
        institutionId: student.institutionId,
        institution: student.institution,
        user: student.user,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Failed to fetch profile' },
      { status: 500 }
    );
  }
}
