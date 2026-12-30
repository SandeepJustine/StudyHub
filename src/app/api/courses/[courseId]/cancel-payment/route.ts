import { NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import prisma from '@/lib/utils/prisma';

/**
 * POST /api/courses/[courseId]/cancel-payment
 * Cancel the student's in-flight (PENDING) course payment so they can choose a
 * payment method and start over. Only allowed when the student is not enrolled
 * and the only transaction for the course is still PENDING. Terminal states
 * (COMPLETED/REFUNDED) are never cancelled here.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  try {
    const user = await getCurrentUserFromRequest(req as any);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { courseId } = await params;

    const student = await prisma.student.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });

    if (!student) {
      return NextResponse.json({ error: 'Student profile not found' }, { status: 400 });
    }

    const enrollment = await prisma.enrollment.findFirst({
      where: { studentId: student.id, courseId },
      select: { id: true },
    });

    if (enrollment) {
      return NextResponse.json(
        { error: 'You are already enrolled in this course' },
        { status: 409 }
      );
    }

    const pending = await prisma.transaction.findMany({
      where: {
        userId: user.id,
        status: 'PENDING',
        OR: [
          { courseId },
          { courseId: null, metadata: { path: ['courseId'], equals: courseId } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, metadata: true },
    });

    if (pending.length === 0) {
      return NextResponse.json({ error: 'No pending payment to cancel' }, { status: 404 });
    }

    for (const tx of pending) {
      await prisma.transaction.update({
        where: { id: tx.id },
        data: {
          status: 'FAILED',
          metadata: {
            ...((tx.metadata as Record<string, unknown>) ?? {}),
            cancellationReason: 'student_cancelled',
            cancelledAt: new Date().toISOString(),
          },
        },
      });
    }

    return NextResponse.json({
      success: true,
      cancelled: pending.length,
      message: 'Pending payment cancelled. You can now choose a payment method.',
    });
  } catch (error: any) {
    console.error('Cancel course payment error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to cancel payment' },
      { status: 500 }
    );
  }
}
