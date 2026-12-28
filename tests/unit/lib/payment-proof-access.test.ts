import { GET } from '@/app/api/admin/payments/[transactionId]/proof/route';
import { getServerSession } from 'next-auth';
import prisma from '@/lib/utils/prisma';
import { readPaymentProof } from '@/lib/courses/payment-proof';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth/auth-options', () => ({ authOptions: {} }));
jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true, default: { transaction: { findUnique: jest.fn() } },
}));
jest.mock('@/lib/courses/payment-proof', () => ({ readPaymentProof: jest.fn() }));
jest.mock('next/server', () => ({
  NextResponse: class {
    status: number;
    body: unknown;
    headers: HeadersInit | undefined;
    constructor(body: unknown, init?: ResponseInit) {
      this.body = body;
      this.status = init?.status || 200;
      this.headers = init?.headers;
    }
    static json(body: unknown, init?: ResponseInit) { return new this(body, init); }
  },
}));

const request = {} as Request;
const context = { params: Promise.resolve({ transactionId: 'transaction-1' }) };

beforeEach(() => jest.resetAllMocks());

it('denies non-admin users before looking up proof', async () => {
  jest.mocked(getServerSession).mockResolvedValue({ user: { role: 'STUDENT' } } as never);
  expect(await GET(request, context)).toMatchObject({ status: 403 });
  expect(prisma.transaction.findUnique).not.toHaveBeenCalled();
  expect(readPaymentProof).not.toHaveBeenCalled();
});

it('serves private proof only to an admin without caching', async () => {
  jest.mocked(getServerSession).mockResolvedValue({ user: { role: 'PLATFORM_ADMIN' } } as never);
  jest.mocked(prisma.transaction.findUnique).mockResolvedValue({
    paymentMethod: 'MANUAL_PAYMENT',
    metadata: { proofFileKey: 'receipt.pdf', proofContentType: 'application/pdf' },
  } as never);
  jest.mocked(readPaymentProof).mockResolvedValue(Buffer.from('%PDF-1.7'));
  expect(await GET(request, context)).toMatchObject({
    status: 200, headers: { 'Cache-Control': 'private, no-store', 'Content-Disposition': 'attachment' },
  });
  expect(readPaymentProof).toHaveBeenCalledWith('receipt.pdf');
});
