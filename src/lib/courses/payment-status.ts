import { TransactionStatus } from '@prisma/client';
import prisma from '@/lib/utils/prisma';

const MANUAL_METHODS = ['MANUAL_PAYMENT', 'SCHOOL_INVOICE'];

export type EnrollmentState = 'not_enrolled' | 'enrolled' | 'completed' | 'payment_pending';

export interface PaymentStatusPayload {
  enrollmentStatus: EnrollmentState;
  transaction: {
    reference: string;
    status: TransactionStatus;
    paymentMethod: string;
    amount: number;
    createdAt: string;
    providerRef: string | null;
    requiresAdminReview: boolean;
    simulated: boolean;
    failureReason?: string;
  } | null;
  canVerify: boolean;
  message?: string;
}

export class StudentProfileNotFoundError extends Error {
  constructor() {
    super('Student profile not found');
    this.name = 'StudentProfileNotFoundError';
  }
}

/**
 * A PENDING payment older than this is treated as abandoned/stale and is no
 * longer allowed to block a fresh enrolment (the user clearly never completed
 * it). Keeps an old stranded transaction from blocking the student forever.
 */
export const STALE_PENDING_MINUTES = 30;

export function isStalePending(
  transaction: { status: string; createdAt: Date } | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!transaction || transaction.status !== 'PENDING') return false;
  return now.getTime() - transaction.createdAt.getTime() > STALE_PENDING_MINUTES * 60 * 1000;
}

/** Marks any abandoned PENDING course payment as FAILED so a new one can proceed. */
export async function abandonStalePendings(userId: string, courseId: string, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - STALE_PENDING_MINUTES * 60 * 1000);
  const stale = await prisma.transaction.findMany({
    where: {
      userId,
      status: 'PENDING',
      createdAt: { lt: cutoff },
      OR: [
        { courseId },
        { courseId: null, metadata: { path: ['courseId'], equals: courseId } },
      ],
    },
    select: { id: true, metadata: true },
  });
  for (const tx of stale) {
    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        status: 'FAILED',
        metadata: {
          ...((tx.metadata as Record<string, unknown>) ?? {}),
          cancellationReason: 'stale_abandoned',
          abandonedAt: now.toISOString(),
        },
      },
    });
  }
  return stale.length;
}

/**
 * Resolves the current payment/enrollment state for a student on a course.
 * Shared by the read-only status endpoint and the direct verification endpoint.
 */
export async function buildPaymentStatusPayload(userId: string, courseId: string): Promise<PaymentStatusPayload> {
  const student = await prisma.student.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (!student) {
    throw new StudentProfileNotFoundError();
  }

  const courseTransactions = {
    userId,
    OR: [
      { courseId },
      { courseId: null, metadata: { path: ['courseId'], equals: courseId } },
    ],
  };
  const [enrollment, latest] = await Promise.all([
    prisma.enrollment.findFirst({
      where: { studentId: student.id, courseId },
      select: { id: true, completedAt: true },
    }),
    prisma.transaction.findFirst({
      where: courseTransactions,
      orderBy: { createdAt: 'desc' },
      select: {
        reference: true,
        status: true,
        paymentMethod: true,
        amount: true,
        createdAt: true,
        providerRef: true,
        metadata: true,
      },
    }),
  ]);

  // Resolve the transaction that represents the current payment state. A stale
  // PENDING must not shadow a newer terminal transaction, and a cancelled or
  // failed attempt must not block a fresh payment (those are not "active").
  const showPending = !enrollment && latest?.status === 'PENDING' && !isStalePending(latest);
  const showCompleted = !enrollment && latest?.status === 'COMPLETED';
  const active = showPending || showCompleted ? latest : null;

  let enrollmentStatus: EnrollmentState = 'not_enrolled';
  if (enrollment) {
    enrollmentStatus = enrollment.completedAt ? 'completed' : 'enrolled';
  } else if (showPending) {
    enrollmentStatus = 'payment_pending';
  }

  const metadata = (active?.metadata ?? null) as Record<string, any> | null;
  const transaction = active
    ? {
        reference: active.reference,
        status: active.status,
        paymentMethod: active.paymentMethod,
        amount: active.amount,
        createdAt: active.createdAt.toISOString(),
        providerRef: active.providerRef ?? null,
        requiresAdminReview: MANUAL_METHODS.includes(active.paymentMethod),
        simulated:
          metadata?.verification?.metadata?.simulated === true ||
          metadata?.providerResponse?.metadata?.simulated === true,
        ...(metadata?.error ? { failureReason: String(metadata.error) } : {}),
        ...(metadata?.webhookFailureReason ? { failureReason: String(metadata.webhookFailureReason) } : {}),
      }
    : null;

  return {
    enrollmentStatus,
    transaction,
    canVerify: transaction?.status === 'PENDING' && !transaction.requiresAdminReview && !enrollment,
  };
}

export async function findVerifiableTransaction(userId: string, courseId: string, reference?: string) {
  return prisma.transaction.findFirst({
    where: {
      userId,
      OR: [
        { courseId },
        { courseId: null, metadata: { path: ['courseId'], equals: courseId } },
      ],
      ...(reference ? { reference } : { status: 'PENDING' }),
    },
    orderBy: { createdAt: 'desc' },
  });
}