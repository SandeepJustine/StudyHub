import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/auth-options';
import { paymentService } from '@/lib/payments/payment-service';
import prisma from '@/lib/utils/prisma';
import type { Prisma } from '@prisma/client';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user || session.user.role !== 'PLATFORM_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type'); // 'pending' | 'manual'
    const pageValue = searchParams.get('page') ?? '1';
    const limitValue = searchParams.get('limit') ?? '50';
    if (!/^[1-9]\d*$/.test(pageValue) || !/^[1-9]\d*$/.test(limitValue)) {
      return NextResponse.json({ error: 'Invalid pagination' }, { status: 400 });
    }
    const page = Number(pageValue);
    const limit = Number(limitValue);
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip) || limit > 50 || skip > 2147483647) {
      return NextResponse.json({ error: 'Invalid pagination' }, { status: 400 });
    }

    const whereClause: Prisma.TransactionWhereInput = {
      status: 'PENDING',
    };

    if (type === 'manual') {
      whereClause.paymentMethod = 'MANUAL_PAYMENT';
    } else if (type === 'auto') {
      whereClause.paymentMethod = { not: 'MANUAL_PAYMENT' };
    }

    const [pending, total] = await Promise.all([
      prisma.transaction.findMany({
        where: whereClause,
        include: {
          user: {
            select: {
              fullName: true,
              email: true,
              phone: true,
            },
          },
          course: {
            select: {
              id: true,
              title: true,
              price: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.transaction.count({ where: whereClause }),
    ]);

    return NextResponse.json({
      success: true,
      data: pending,
      count: pending.length,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error: unknown) {
    console.error('Failed to fetch pending payments:', error);
    return NextResponse.json(
      { error: 'Failed to fetch pending payments' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user || session.user.role !== 'PLATFORM_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { transactionId, reference, action } = body; // action: 'verify' | 'reject'

    if (!transactionId && !reference) {
      return NextResponse.json(
        { error: 'transactionId or reference is required' },
        { status: 400 }
      );
    }

    let transaction;
    if (transactionId) {
      transaction = await prisma.transaction.findUnique({
        where: { id: transactionId },
        include: {
          user: { select: { id: true, email: true, fullName: true } },
          course: { select: { id: true, title: true, instructorId: true } },
        },
      });
    } else if (reference) {
      transaction = await prisma.transaction.findUnique({
        where: { reference },
        include: {
          user: { select: { id: true, email: true, fullName: true } },
          course: { select: { id: true, title: true, instructorId: true } },
        },
      });
    }

    if (!transaction) {
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    if (transaction.status === 'COMPLETED') {
      return NextResponse.json({
        success: true,
        data: { status: 'COMPLETED', message: 'Payment already verified' },
      });
    }

    if (transaction.status === 'FAILED') {
      return NextResponse.json(
        { error: 'Cannot verify a failed transaction' },
        { status: 400 }
      );
    }

    if (action === 'reject') {
      await prisma.transaction.update({
        where: { id: transaction.id },
        data: { status: 'FAILED', completedAt: new Date() },
      });

      // Notify user
      const { notificationService } = await import('@/lib/notifications/notification-service');
      await notificationService.send({
        userId: transaction.userId,
        type: 'SYSTEM_ALERT',
        title: 'Payment Rejected',
        message: `Your manual payment for ${transaction.course?.title} was rejected. Please check the proof and try again.`,
        channel: ['EMAIL', 'PUSH'],
        priority: 'high',
      });

      return NextResponse.json({
        success: true,
        data: { status: 'FAILED', message: 'Payment rejected' },
      });
    }

    // For manual payments, verify directly
    if (transaction.paymentMethod === 'MANUAL_PAYMENT') {
      await prisma.transaction.update({
        where: { id: transaction.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });

      // Create enrollment
      const student = await prisma.student.findUnique({
        where: { userId: transaction.userId },
        select: { id: true },
      });

      if (student && transaction.courseId) {
        const existing = await prisma.enrollment.findFirst({
          where: { studentId: student.id, courseId: transaction.courseId },
        });

        if (!existing) {
          const course = await prisma.course.findUnique({
            where: { id: transaction.courseId },
            select: { modules: true, instructorId: true },
          });

          if (course) {
            await prisma.enrollment.create({
              data: {
                studentId: student.id,
                courseId: transaction.courseId,
                totalModules: course.modules.length,
                startedAt: new Date(),
              },
            });

            await prisma.course.update({
              where: { id: transaction.courseId },
              data: { studentsCount: { increment: 1 } },
            });

            await prisma.instructor.update({
              where: { id: course.instructorId },
              data: { studentsCount: { increment: 1 } },
            });
          }
        }
      }

      // Notify user
      const { notificationService } = await import('@/lib/notifications/notification-service');
      await notificationService.send({
        userId: transaction.userId,
        type: 'PAYMENT_CONFIRMATION',
        title: 'Payment Verified - Enrollment Confirmed',
        message: `Your manual payment for ${transaction.course?.title} has been verified. You are now enrolled!`,
        channel: ['EMAIL', 'PUSH'],
        priority: 'high',
      });

      return NextResponse.json({
        success: true,
        data: {
          transactionId: transaction.id,
          reference: transaction.reference,
          status: 'COMPLETED',
          verified: true,
        },
      });
    }

    // For auto payments (mobile money, card), use payment service verification
    const verification = await paymentService.verifyPayment(transaction.reference);

    return NextResponse.json({
      success: true,
      data: {
        transactionId: transaction.id,
        reference: transaction.reference,
        status: verification.status,
        verified: verification.verified,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Verification failed' },
      { status: 500 }
    );
  }
}