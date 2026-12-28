import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth/auth-options';
import prisma from '@/lib/utils/prisma';
import { readPaymentProof } from '@/lib/courses/payment-proof';

export async function GET(_req: Request, { params }: { params: Promise<{ transactionId: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'PLATFORM_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const { transactionId } = await params;
    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
      select: { paymentMethod: true, metadata: true },
    });
    const metadata = transaction?.metadata;
    if (transaction?.paymentMethod !== 'MANUAL_PAYMENT' || !metadata || typeof metadata !== 'object' ||
        Array.isArray(metadata) || typeof metadata.proofFileKey !== 'string' ||
        typeof metadata.proofContentType !== 'string' ||
        !['image/jpeg', 'image/png', 'application/pdf'].includes(metadata.proofContentType)) {
      return NextResponse.json({ error: 'Payment proof not found' }, { status: 404 });
    }
    const bytes = await readPaymentProof(metadata.proofFileKey);
    return new NextResponse(Uint8Array.from(bytes).buffer, {
      headers: {
        'Content-Type': metadata.proofContentType,
        'Content-Disposition': 'attachment',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Payment proof retrieval failed:', error);
    return NextResponse.json({ error: 'Failed to retrieve payment proof' }, { status: 500 });
  }
}
