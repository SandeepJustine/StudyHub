import { getServerSession } from 'next-auth';
import prisma from '@/lib/utils/prisma';
import { GET } from '@/app/api/admin/payments/route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, options?: { status?: number }) => ({
      status: options?.status ?? 200,
      json: async () => body,
    }),
  },
}));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth/auth-options', () => ({ authOptions: {} }));
jest.mock('@/lib/payments/payment-service', () => ({ paymentService: {} }));
jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: { transaction: { findMany: jest.fn(), count: jest.fn() } },
}));

const session = getServerSession as jest.Mock;
const findMany = prisma.transaction.findMany as jest.Mock;
const count = prisma.transaction.count as jest.Mock;
const request = (query: string) => ({ url: `http://localhost/api/admin/payments${query}` } as Request);

beforeEach(() => {
  jest.resetAllMocks();
  session.mockResolvedValue({ user: { role: 'PLATFORM_ADMIN' } });
  findMany.mockResolvedValue([{ id: 'payment' }]);
  count.mockResolvedValue(23);
});

it('returns a stable page of ten pending transactions and the full count', async () => {
  const response = await GET(request('?page=2&limit=10&type=manual'));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    data: [{ id: 'payment' }],
    pagination: { page: 2, limit: 10, total: 23, totalPages: 3 },
  });
  const where = { status: 'PENDING', paymentMethod: 'MANUAL_PAYMENT' };
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
    where, skip: 10, take: 10, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  }));
  expect(count).toHaveBeenCalledWith({ where });
});

it('rejects invalid pagination and unauthorized users before querying', async () => {
  for (const query of ['?page=0', '?page=1.5', '?page=1e2', '?limit=51', '?page=999999999999999999']) {
    expect((await GET(request(query))).status).toBe(400);
  }
  session.mockResolvedValue({ user: { role: 'STUDENT' } });
  expect((await GET(request('?page=1&limit=10'))).status).toBe(403);
  expect(findMany).not.toHaveBeenCalled();
});
