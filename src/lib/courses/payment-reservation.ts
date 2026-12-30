import { Prisma } from '@prisma/client';
import prisma from '@/lib/utils/prisma';
import { AppError } from '@/lib/utils/errors';
import { abandonStalePendings } from '@/lib/courses/payment-status';

export async function reserveCoursePayment(
  userId: string,
  courseId: string,
  data: Prisma.TransactionUncheckedCreateInput,
) {
  // Abandon any stale/abandoned pending payment so it can't block a new one
  await abandonStalePendings(userId, courseId);

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${userId}), hashtext(${courseId}))`;
    const [course, student] = await Promise.all([
      tx.course.findUnique({ where: { id: courseId }, select: { price: true, status: true, instructorId: true } }),
      tx.student.findUnique({ where: { userId }, select: { id: true } }),
    ]);
    if (!student) throw new AppError('Student profile not found', 'NOT_FOUND', 404);
    if (!course || course.status !== 'APPROVED' || course.price <= 0 ||
        data.userId !== userId || data.courseId !== courseId || data.amount !== course.price ||
        (data.currency && data.currency !== 'MWK')) {
      throw new AppError('Course price or payment details are invalid', 'INVALID_COURSE_PAYMENT', 400);
    }
    const enrolled = await tx.enrollment.findFirst({
      where: { courseId, student: { userId } },
      select: { id: true },
    });
    if (enrolled) throw new AppError('Already enrolled in this course', 'ALREADY_ENROLLED', 409);

    const existing = await tx.transaction.findFirst({
      where: {
        userId,
        status: { in: ['PENDING', 'COMPLETED'] },
        OR: [
          { courseId },
          { courseId: null, metadata: { path: ['courseId'], equals: courseId } },
        ],
      },
      select: { status: true },
    });
    if (existing) {
      throw new AppError(
        existing.status === 'PENDING'
          ? 'A payment is already pending for this course. Check its status before trying again.'
          : 'A payment was already completed for this course. Contact support if enrolment is missing.',
        'PAYMENT_EXISTS', 409,
      );
    }
    return tx.transaction.create({ data: { ...data, instructorId: course.instructorId } });
  });
}
