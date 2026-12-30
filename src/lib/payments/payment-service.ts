import prisma from '@/lib/utils/prisma';
import { AppError, PaymentError } from '@/lib/utils/errors';
import { NotificationService } from '@/lib/notifications/notification-service';
import { PaymentMethod } from '@/hooks/types/subscription';
import {
  PaymentRequest, 
  PaymentResult, 
  PaymentProvider,
  PaymentVerification,
  RevenueSplit 
} from './types';
import { AirtelMoneyAdapter } from './adapters/airtel-money.adapter';
import { MpambaAdapter } from './adapters/tnm-mpamba.adapter';
import { PayChanguAdapter } from './adapters/paychangu.adapter';
import { BankTransferAdapter } from './adapters/bank-transfer.adapters';
import { logger } from '@/lib/utils/logger';
import { reserveCoursePayment } from '@/lib/courses/payment-reservation';
import type { Prisma } from '@prisma/client';

// Providers/merchant codes differ on the currency label (e.g. PayChangu returns
// "MK" while the transaction was created with "MWK") for the same currency.
const CURRENCY_ALIASES: Record<string, string> = { MWK: 'MK' };

function sameCurrency(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const norm = (c: string) => CURRENCY_ALIASES[c.trim().toUpperCase()] ?? c.trim().toUpperCase();
  return norm(a) === norm(b);
}

export class PaymentService {
  private providers: Map<PaymentMethod, PaymentProvider> = new Map();
  private notificationService: NotificationService;

  constructor() {
    this.notificationService = new NotificationService();
    this.initializeProviders();
  }

  /**
   * When explicitly enabled in development, payments are simulated so that
   * the full payment → verification → enrollment/subscription flow
   * can be tested end-to-end without real PayChangu API calls.
   */
  private get isDevMode(): boolean {
     return process.env.NODE_ENV === 'development' && process.env.PAYMENT_SIMULATION_ENABLED === 'true';
  }

  /**
   * Initialize payment providers
   */
  private initializeProviders() {
    // Card Payment (PayChangu handles Visa/Mastercard)
    if (process.env.PAYCHANGU_SECRET_KEY || this.isDevMode) {
      const payChangu = new PayChanguAdapter();
      this.providers.set('PAYCHANGU', payChangu);
      this.providers.set('VISA', payChangu);
      this.providers.set('MASTERCARD', payChangu);

      // Mobile money via PayChangu — register when PayChangu is configured
      this.providers.set('AIRTEL_MONEY', new AirtelMoneyAdapter());
      this.providers.set('TNM_MPAMBA', new MpambaAdapter());
    }

    // Bank Transfer (always available)
    this.providers.set('MANUAL_PAYMENT', new BankTransferAdapter());
    this.providers.set('SCHOOL_INVOICE', new BankTransferAdapter());
  }

  /**
   * Process a payment
   */
  async processPayment(request: PaymentRequest): Promise<PaymentResult> {
    const { userId, amount, method, metadata } = request;

    logger.info('Processing payment', { userId, amount, method, reference: metadata?.reference });

    // Validate amount
    if (!Number.isInteger(amount) || amount <= 0) {
      logger.error('Invalid payment amount', undefined, { userId, amount, method });
      throw new AppError('Invalid payment amount', 'INVALID_AMOUNT', 400);
    }

    if (metadata?.type === 'course_enrollment' &&
        (typeof metadata.courseId !== 'string' || !metadata.courseId ||
         !['AIRTEL_MONEY', 'TNM_MPAMBA'].includes(method))) {
      throw new AppError('Invalid course payment details', 'INVALID_COURSE_PAYMENT', 400);
    }
    if (metadata?.type === 'course_enrollment') {
      const phone = typeof metadata.phone === 'string' ? metadata.phone.replace(/\s/g, '') : '';
      const valid = method === 'AIRTEL_MONEY'
        ? /^(099|098|\+26599|\+26598)\d{7}$/.test(phone)
        : /^(088|\+26588)\d{7}$/.test(phone);
      if (!valid) throw new AppError('Enter a valid phone number for the selected payment method', 'INVALID_PHONE', 400);
    }

    // Get provider
    const provider = this.getProvider(method);

    // Generate reference
    const reference = this.generateReference();

    // Create transaction record
    const transactionData: Prisma.TransactionUncheckedCreateInput = {
        userId,
        amount,
        currency: 'MWK',
        paymentMethod: method,
        status: 'PENDING',
        reference,
        description: metadata?.description,
        metadata,
        ...(metadata?.instructorId && {
          instructorId: metadata.instructorId,
        }),
        ...(metadata?.type === 'course_enrollment' && metadata.courseId && { courseId: metadata.courseId }),
    };
    const isCoursePayment = metadata?.type === 'course_enrollment' && Boolean(metadata.courseId);
    const transaction = isCoursePayment && metadata?.courseId
      ? await reserveCoursePayment(userId, metadata.courseId, transactionData)
      : await prisma.transaction.create({ data: transactionData });

    logger.info('Transaction created', { transactionId: transaction.id, reference, method });

    try {
      // Initiate payment with provider
      const result = await provider.initiatePayment({
        userId,
        amount,
        method,
        metadata: {
          ...metadata,
          reference,
          phone: metadata?.phone,
          email: metadata?.email,
        },
      });

      logger.info('Payment initiated', { transactionId: transaction.id, reference, success: result.success, message: result.message });

      if (result.success) {
        // Update transaction with provider reference
        await prisma.transaction.updateMany({
          where: { id: transaction.id, status: 'PENDING' },
          data: {
            providerRef: result.providerReference,
            metadata: {
              ...(transaction.metadata as any),
              providerResponse: result,
            },
          },
        });

        // In development mode, auto-verify and complete the transaction
        // so the full payment → verification → enrollment/subscription flow works end-to-end
        // without real PayChangu API calls or mobile money confirmations.
        if (this.isDevMode) {
          logger.info('Dev mode: auto-verifying payment', { transactionId: transaction.id, reference });
          const verification = await provider.verifyPayment(reference);
          if (verification.verified) {
            await this.completeTransaction(transaction.id, verification);
          }
        }
      }

      if (!result.success && isCoursePayment) {
        logger.warn('Course payment initiation has an uncertain outcome; leaving it pending', { transactionId: transaction.id, reference });
        throw new AppError(
          'Payment status is uncertain. Check the existing payment or contact support before trying again.',
          'PAYMENT_UNCERTAIN', 409,
        );
      }

      return {
        ...result,
        reference,
        transactionId: transaction.id,
      };
    } catch (error: any) {
      logger.error('Payment processing failed', error, { transactionId: transaction.id, reference, method });

      // An initiation timeout can occur after the provider accepted a charge.
      if (isCoursePayment) {
        throw new AppError(
          'Payment status is uncertain. Check the existing payment or contact support before trying again.',
          'PAYMENT_UNCERTAIN', 409,
        );
      }

      // Mark transaction as failed
      await prisma.transaction.update({
        where: { id: transaction.id },
        data: {
          status: 'FAILED',
          metadata: {
            ...(transaction.metadata as any),
            error: error.message,
          },
        },
      });

      throw new PaymentError(
        error.message || 'Payment processing failed. Please try again.',
        { providerError: error }
      );
    }
  }

  /**
   * Verify a payment
   */
  async verifyPayment(reference: string): Promise<PaymentVerification> {
    const transaction = await prisma.transaction.findUnique({
      where: { reference },
    });

    if (!transaction) {
      logger.error('Transaction not found for verification', undefined, { reference });
      throw new AppError('Transaction not found', 'NOT_FOUND', 404);
    }

    if (transaction.status === 'COMPLETED') {
      return {
        verified: true,
        status: 'COMPLETED',
        providerReference: transaction.providerRef || undefined,
      };
    }

    if (transaction.courseId && ['MANUAL_PAYMENT', 'SCHOOL_INVOICE'].includes(transaction.paymentMethod)) {
      throw new AppError('This payment requires administrator review', 'MANUAL_REVIEW_REQUIRED', 409);
    }

    const provider = this.getProvider(transaction.paymentMethod);
    logger.info('Verifying payment', { reference, method: transaction.paymentMethod });
    const verification = await provider.verifyPayment(reference);

    logger.info('Payment verification result', { reference, verified: verification.verified, status: verification.status });

    if (verification.verified) {
      await this.completeTransaction(transaction.id, verification);
    }

    return verification;
  }

  /**
   * Complete a successful transaction
   */
  private async completeTransaction(
    transactionId: string,
    verification: PaymentVerification
  ) {
    const current = await prisma.transaction.findUnique({ where: { id: transactionId } });
    const currentMetadata = current?.metadata;
    if (currentMetadata && typeof currentMetadata === 'object' && !Array.isArray(currentMetadata) &&
        currentMetadata.type === 'course_enrollment') {
      return this.completeCourseTransaction(transactionId, verification);
    }

    const transaction = await prisma.transaction.update({
      where: { id: transactionId, status: { not: 'COMPLETED' } },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        providerRef: verification.providerReference,
        metadata: {
          // Important: We must fetch existing metadata first, then merge.
          // Otherwise, we overwrite the metadata set during payment initiation.
          ...((await this.getTransactionMetadata(transactionId)) as any),
          verification,
        },
      },
      include: { user: true },
    });

    if (!transaction) {
      return null; // Transaction was already completed
    }

    // Send payment confirmation
    await this.notificationService.sendPaymentConfirmation(
      transaction.userId,
      {
        amount: transaction.amount,
        planName: transaction.description || 'Purchase',
        paymentMethod: transaction.paymentMethod,
        transactionReference: transaction.reference,
      }
    );

    // Handle post-payment actions (e.g., activate subscription)
    const metadata = transaction.metadata as any;
    if (metadata?.type === 'subscription') {
      const subscription = await prisma.subscription.findFirst({
        where: { userId: transaction.userId, status: 'pending' },
        orderBy: { createdAt: 'desc' },
      });
      if (subscription) {
        await prisma.subscription.update({
          where: { id: subscription.id },
          data: { status: 'active' },
        });
        if (subscription.institutionId && metadata.tier.startsWith('INSTITUTION_')) {
          await prisma.institution.update({
            where: { id: subscription.institutionId },
            data: { tier: metadata.tier },
          });
        }
      }
    } else if (metadata?.type === 'subscription_upgrade' && metadata.subscriptionId) {
      const { subscriptionId, newTier, newCycle } = metadata;
      const subscription = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
      if (subscription) {
        await prisma.subscription.update({
          where: { id: subscriptionId },
          data: {
            tier: newTier,
            cycle: newCycle,
            status: 'active',
            endDate: new Date(new Date().setFullYear(new Date().getFullYear() + (newCycle === 'ANNUAL' ? 1 : 0))),
          },
        });
        if (subscription.institutionId && newTier.startsWith('INSTITUTION_')) {
          await prisma.institution.update({
            where: { id: subscription.institutionId },
            data: { tier: newTier },
          });
        }
      }
    }

    // Calculate revenue share if applicable (also sets transaction.instructorPayout)
    let instructorId = transaction.instructorId;
    if (!instructorId && metadata?.courseId) {
      // Course enrollment payments: the instructor is on the Course row,
      // not the Transaction row, so resolve it here.
      const course = await prisma.course.findUnique({
        where: { id: metadata.courseId },
        select: { instructorId: true },
      });
      instructorId = course?.instructorId ?? null;
    }
    if (instructorId) {
      await this.calculateRevenueShare({ ...transaction, instructorId });
    }

    return transaction;
  }

  async completeManualCoursePayment(transactionId: string) {
    return this.completeCourseTransaction(transactionId, { verified: true, status: 'COMPLETED' }, true);
  }

  private async completeCourseTransaction(transactionId: string, verification: PaymentVerification, manual = false) {
    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Transaction" WHERE "id" = ${transactionId} FOR UPDATE`;
      const transaction = await tx.transaction.findUnique({ where: { id: transactionId } });
      if (!transaction) throw new AppError('Transaction not found', 'NOT_FOUND', 404);
      if (transaction.status === 'COMPLETED') return { transaction, completed: false };
      if (transaction.status !== 'PENDING') {
        throw new AppError('Payment requires manual reconciliation', 'PAYMENT_RECONCILIATION_REQUIRED', 409);
      }

      const metadata = transaction.metadata;
      if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) ||
          (manual && transaction.paymentMethod !== 'MANUAL_PAYMENT') ||
          (!manual && ['MANUAL_PAYMENT', 'SCHOOL_INVOICE'].includes(transaction.paymentMethod))) {
        throw new AppError('Invalid course payment record', 'INVALID_PAYMENT', 500);
      }
      const courseId = manual ? transaction.courseId : metadata.courseId;
      if (typeof courseId !== 'string' || (!manual && metadata.type !== 'course_enrollment') ||
          (transaction.courseId !== null && transaction.courseId !== courseId)) {
        throw new AppError('Invalid course payment record', 'INVALID_PAYMENT', 500);
      }
      const details = verification.metadata;
      const simulated = this.isDevMode && details?.simulated === true;
      if (!verification.verified || verification.status !== 'COMPLETED' ||
          (!manual && !simulated && (!details || Number(details.amount) !== transaction.amount ||
            !sameCurrency(details.currency, transaction.currency) || details.charge_id !== transaction.reference))) {
        throw new AppError('Payment confirmation does not match the transaction', 'PAYMENT_MISMATCH', 409);
      }

      const student = await tx.student.findUnique({ where: { userId: transaction.userId }, select: { id: true } });
      const course = await tx.course.findUnique({
        where: { id: courseId },
        select: { instructorId: true, modules: { select: { id: true } }, instructor: { select: { revenueShare: true } } },
      });
      if (!student || !course) throw new AppError('Payment requires manual reconciliation', 'PAYMENT_RECONCILIATION_REQUIRED', 409);

      const created = await tx.enrollment.createMany({
        data: [{ studentId: student.id, courseId, totalModules: course.modules.length, completedModules: [], startedAt: new Date() }],
        skipDuplicates: true,
      });
      const enrollment = await tx.enrollment.findUniqueOrThrow({
        where: { studentId_courseId: { studentId: student.id, courseId } },
        select: { id: true },
      });
      if (created.count) {
        await tx.course.update({ where: { id: courseId }, data: { studentsCount: { increment: 1 } } });
      }
      const revenueShare = course.instructor.revenueShare ?? 0.70;
      if (!Number.isFinite(revenueShare) || revenueShare < 0 || revenueShare > 1) {
        throw new AppError('Payment requires manual reconciliation', 'PAYMENT_RECONCILIATION_REQUIRED', 409);
      }
      const instructorPayout = Math.floor(transaction.amount * revenueShare);
      await tx.instructor.update({
        where: { id: course.instructorId },
        data: {
          ...(created.count ? { studentsCount: { increment: 1 } } : {}),
          totalEarnings: { increment: transaction.amount },
          pendingEarnings: { increment: instructorPayout },
        },
      });
      const updated = await tx.transaction.update({
        where: { id: transactionId },
        data: {
          status: 'COMPLETED',
          courseId,
          completedAt: new Date(),
          providerRef: verification.providerReference ?? transaction.providerRef,
          revenueSplit: revenueShare,
          platformFee: transaction.amount - instructorPayout,
          instructorPayout,
          metadata: { ...metadata, verification: JSON.parse(JSON.stringify(verification)), enrollmentId: enrollment.id },
        },
      });
      return { transaction: updated, completed: true };
    });

    if (outcome.completed) {
      try {
        await this.notificationService.sendPaymentConfirmation(outcome.transaction.userId, {
          amount: outcome.transaction.amount,
          planName: outcome.transaction.description || 'Purchase',
          paymentMethod: outcome.transaction.paymentMethod,
          transactionReference: outcome.transaction.reference,
        });
      } catch (error) {
        logger.error('Course payment confirmation notification failed', error instanceof Error ? error : new Error(String(error)), { transactionId });
      }
    }
    return outcome.transaction;
  }

  /**
   * Calculate revenue share for instructor
   */
  private async calculateRevenueShare(transaction: any) {
    const instructor = await prisma.instructor.findUnique({
      where: { id: transaction.instructorId },
    });

    if (!instructor) return;

    const revenueShare = instructor.revenueShare || 0.70;
    const instructorEarnings = Math.floor(transaction.amount * revenueShare);
    const platformFee = transaction.amount - instructorEarnings;

    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        revenueSplit: revenueShare,
        platformFee,
        instructorPayout: instructorEarnings,
      },
    });

    // Keep denormalized counters on Instructor in sync so the dashboard
    // reflects live data without requiring a separate aggregation query.
    await prisma.instructor.update({
      where: { id: instructor.id },
      data: {
        totalEarnings: { increment: transaction.amount },
        pendingEarnings: { increment: instructorEarnings },
      },
    });
  }

  /**
   * Process a refund
   */
  async processRefund(transactionId: string, amount?: number, reason?: string) {
    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction) {
      throw new AppError('Transaction not found', 'NOT_FOUND', 404);
    }

    if (transaction.status !== 'COMPLETED') {
      throw new AppError('Only completed transactions can be refunded', 'INVALID_STATUS', 400);
    }

    const refundAmount = amount || transaction.amount;
    
    if (refundAmount > transaction.amount) {
      throw new AppError('Refund amount exceeds transaction amount', 'INVALID_AMOUNT', 400);
    }

    const provider = this.getProvider(transaction.paymentMethod);
    
    if (!provider.refundPayment) {
      throw new AppError('Refunds not supported for this payment method', 'UNSUPPORTED', 400);
    }

    const refund = await provider.refundPayment(transaction.providerRef!, refundAmount);

    if (refund.success) {
      await prisma.transaction.update({
        where: { id: transactionId },
        data: {
          status: 'REFUNDED',
          refundedAmount: refundAmount,
          refundedAt: new Date(),
          metadata: {
            ...(transaction.metadata as any),
            refund: {
              amount: refundAmount,
              reason,
              refundId: refund.refundId,
              processedAt: new Date().toISOString(),
            },
          },
        },
      });

      // Notify user
      await this.notificationService.send({
        userId: transaction.userId,
        type: 'REFUND_PROCESSED',
        title: 'Refund Processed',
        message: `A refund of MWK ${refundAmount.toLocaleString()} has been processed for your transaction ${transaction.reference}.`,
        channel: ['EMAIL', 'SMS'],
        priority: 'high',
      });
    }

    return refund;
  }

  /**
   * Handle payment webhook
   */
  async handleWebhook(method: any, payload: any) {
    logger.info('Received webhook', { method, eventType: payload.event_type || payload.type, chargeId: payload.data?.charge_id || payload.data?.ref_id || payload.id });

    const provider = this.getProvider(method as any);
    await provider.handleWebhook(payload);

    // Process webhook payload
    const chargeId = payload.data?.charge_id || payload.data?.ref_id || payload.id;
    const status = payload.data?.status || payload.status;
    const eventType = payload.event_type || payload.type;

    if (typeof chargeId !== 'string' || !chargeId || typeof status !== 'string' || !status) {
      logger.warn('Webhook received without a valid charge ID or status', { method });
      return;
    }

    // Find transaction by provider reference
    const transactionReference = payload.data?.trans_id;
    const transaction = await prisma.transaction.findFirst({
      where: {
        OR: [
          { providerRef: chargeId },
          { reference: chargeId },
          ...(typeof transactionReference === 'string' && transactionReference
            ? [{ providerRef: transactionReference }]
            : []),
        ],
      },
    });

    if (!transaction) {
      console.warn(`Webhook received for unknown transaction: ${chargeId}`);
      return;
    }

    const normalizedStatus = this.normalizeStatus(status);
    const metadata = transaction.metadata;
    const coursePayment = metadata && typeof metadata === 'object' && !Array.isArray(metadata) &&
      metadata.type === 'course_enrollment';

    // Only update if status changed
    if (transaction.status !== normalizedStatus) {
      if (normalizedStatus === 'COMPLETED') {
        const verification = coursePayment
          ? await this.getProvider(transaction.paymentMethod).verifyPayment(transaction.reference)
          : { verified: true, status: 'COMPLETED' as const, providerReference: chargeId, metadata: payload };
        if (verification.verified && verification.status === 'COMPLETED') {
          await this.completeTransaction(transaction.id, verification);
        }
      } else if (normalizedStatus === 'FAILED') {
        if (coursePayment) {
          logger.warn('Course payment failure requires reconciliation', { transactionId: transaction.id });
          return;
        }
        await prisma.transaction.update({
          where: { id: transaction.id },
          data: {
            status: 'FAILED',
            metadata: {
              ...((transaction.metadata as any) || {}),
              webhookFailureReason: payload.data?.logs || payload.message,
            },
          },
        });
      }
    }
  }

  /**
   * Auto-verify pending payments (fallback when webhook fails)
   * Call this from a cron job or scheduled task
   */
  async verifyPendingPayments(maxAgeMinutes: number = 30) {
    const cutoffTime = new Date(Date.now() - maxAgeMinutes * 60 * 1000);

    const pendingTransactions = await prisma.transaction.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lt: cutoffTime },
        paymentMethod: { not: 'MANUAL_PAYMENT' },
      },
      take: 50,
    });

    const results = {
      verified: 0,
      failed: 0,
      stillPending: 0,
    };

    for (const transaction of pendingTransactions) {
      try {
        const provider = this.getProvider(transaction.paymentMethod);
        const verification = await provider.verifyPayment(transaction.reference);

        if (verification.verified && verification.status === 'COMPLETED') {
          await this.completeTransaction(transaction.id, verification);
          results.verified++;
        } else if (verification.status === 'FAILED' &&
          !(transaction.metadata && typeof transaction.metadata === 'object' &&
            !Array.isArray(transaction.metadata) && transaction.metadata.type === 'course_enrollment')) {
          await prisma.transaction.update({
            where: { id: transaction.id },
            data: {
              status: 'FAILED',
              metadata: {
                ...((transaction.metadata as any) || {}),
                autoVerificationFailed: true,
                verificationError: verification.metadata,
              },
            },
          });
          results.failed++;
        } else {
          results.stillPending++;
        }
      } catch (error) {
        console.error(`Auto-verification failed for ${transaction.reference}:`, error);
        results.stillPending++;
      }
    }

    return results;
  }

  /**
   * Get pending payments that need verification
   */
  async getPendingVerifications(maxAgeMinutes: number = 30) {
    const cutoffTime = new Date(Date.now() - maxAgeMinutes * 60 * 1000);

    return prisma.transaction.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lt: cutoffTime },
        paymentMethod: { not: 'MANUAL_PAYMENT' },
      },
      select: {
        id: true,
        reference: true,
        providerRef: true,
        paymentMethod: true,
        amount: true,
        createdAt: true,
        attempts: true,
      },
      take: 50,
    });
  }

  private normalizeStatus(status: string): 'PENDING' | 'COMPLETED' | 'FAILED' {
    const normalized = status.toLowerCase();
    if (['success', 'completed', 'paid', 'active'].includes(normalized)) {
      return 'COMPLETED';
    }
    if (['failed', 'cancelled', 'declined', 'expired'].includes(normalized)) {
      return 'FAILED';
    }
    return 'PENDING';
  }

  /**
   * Get available payment methods
   */
  getAvailableMethods(): PaymentMethod[] {
    return Array.from(this.providers.keys());
  }

  /**
   * Check if payment method is available
   */
  isMethodAvailable(method: PaymentMethod): boolean {
    return this.providers.has(method);
  }

  /**
   * Get provider for payment method
   */
  private getProvider(method: PaymentMethod): PaymentProvider {
    const provider = this.providers.get(method);
    if (!provider) {
      throw new AppError(
        `Payment method ${method} is not available`,
        'PROVIDER_UNAVAILABLE',
        400
      );
    }
    return provider;
  }

  /**
   * Generate unique payment reference
   */
  private generateReference(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 8);
    return `SH-${timestamp}-${random}`.toUpperCase();
  }

  /**
   * Get transaction metadata
   */
  private async getTransactionMetadata(transactionId: string) {
    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
      select: { metadata: true },
    });
    return transaction?.metadata;
  }
}

export const paymentService = new PaymentService();