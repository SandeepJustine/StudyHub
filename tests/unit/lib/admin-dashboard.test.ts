import prisma from '@/lib/utils/prisma';
import { getAdminDashboardMetrics } from '@/lib/analytics/admin-dashboard';

jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: {
    user: { count: jest.fn() },
    institution: { count: jest.fn() },
    course: { count: jest.fn() },
    enrollment: { count: jest.fn(), findMany: jest.fn() },
    subscription: { count: jest.fn(), groupBy: jest.fn(), findMany: jest.fn() },
    transaction: { groupBy: jest.fn(), findMany: jest.fn() },
  },
}));

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-26T12:00:00Z'));
  jest.resetAllMocks();
  (prisma.user.count as jest.Mock).mockResolvedValueOnce(100).mockResolvedValueOnce(25);
  (prisma.institution.count as jest.Mock).mockResolvedValue(3);
  (prisma.course.count as jest.Mock).mockResolvedValue(12);
  (prisma.enrollment.count as jest.Mock).mockResolvedValue(40);
  (prisma.subscription.count as jest.Mock).mockResolvedValueOnce(5).mockResolvedValueOnce(1);
  (prisma.subscription.groupBy as jest.Mock).mockResolvedValue([
    { tier: 'STUDENT_BASIC', cycle: 'MONTHLY', _count: { _all: 2 }, _sum: { amount: 2400 } },
    { tier: 'STUDENT_BASIC', cycle: 'ANNUAL', _count: { _all: 1 }, _sum: { amount: 12000 } },
    { tier: 'INSTITUTION_GOLD', cycle: 'ANNUAL', _count: { _all: 1 }, _sum: { amount: 12000 } },
  ]);
  (prisma.transaction.groupBy as jest.Mock).mockResolvedValue([
    { paymentMethod: 'PAYCHANGU', _sum: { amount: 5000 } },
  ]);
  (prisma.transaction.findMany as jest.Mock).mockResolvedValueOnce([
    { id: 'one', amount: 5000, createdAt: new Date('2026-12-25T10:00:00Z'), completedAt: new Date('2026-12-26T10:00:00Z'), user: { fullName: 'Ada' }, course: null },
  ]).mockResolvedValueOnce([]);
  (prisma.enrollment.findMany as jest.Mock).mockResolvedValue([
    { id: 'two', startedAt: new Date('2026-12-24T10:00:00Z'), student: { user: { fullName: 'Sam' } }, course: { title: 'Maths' } },
  ]);
  (prisma.subscription.findMany as jest.Mock).mockResolvedValue([
    { id: 'three', createdAt: new Date('2026-12-26T11:00:00Z'), tier: 'STUDENT_BASIC', user: { fullName: 'Lee' } },
  ]);
});

afterEach(() => jest.useRealTimers());

it('calculates current platform totals, normalized MRR, period metrics and chronological activity', async () => {
  const result = await getAdminDashboardMetrics('7d');

  expect(result).toMatchObject({
    totalUsers: 100, activeUsers: 25, totalInstitutions: 3, totalCourses: 12,
    totalEnrollments: 40, activeSubscriptions: 4, mrr: 4400,
    revenuePerSubscription: 1100, churnRate: 20,
    revenueByMethod: [{ method: 'PAYCHANGU', amount: 5000 }],
    subscriptionsByTier: [{ tier: 'STUDENT_BASIC', count: 3 }, { tier: 'INSTITUTION_GOLD', count: 1 }],
  });
  expect(result.recentActivity.map((item) => item.id)).toEqual(['subscription-three', 'payment-one', 'enrollment-two']);
  const start = new Date('2026-12-19T12:00:00Z');
  expect(prisma.user.count).toHaveBeenNthCalledWith(2, {
    where: { lastLoginAt: { gte: start, lte: new Date('2026-12-26T12:00:00Z') } },
  });
  expect(prisma.transaction.groupBy).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({
      status: 'COMPLETED',
      OR: [
        { completedAt: { gte: start, lte: new Date('2026-12-26T12:00:00Z') } },
        { completedAt: null, createdAt: { gte: start, lte: new Date('2026-12-26T12:00:00Z') } },
      ],
    }),
  }));
});

it('handles empty subscription data without dividing by zero', async () => {
  (prisma.subscription.groupBy as jest.Mock).mockResolvedValue([]);
  (prisma.subscription.count as jest.Mock).mockReset().mockResolvedValue(0);
  const result = await getAdminDashboardMetrics('30d');
  expect(result).toMatchObject({ activeSubscriptions: 0, mrr: 0, revenuePerSubscription: 0, churnRate: 0, subscriptionsByTier: [] });
});

it('propagates database failures instead of reporting zero statistics', async () => {
  (prisma.institution.count as jest.Mock).mockRejectedValue(new Error('database unavailable'));
  await expect(getAdminDashboardMetrics('30d')).rejects.toThrow('database unavailable');
});
