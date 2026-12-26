import prisma from '@/lib/utils/prisma';

export const dashboardTimeframes = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '1y': 365,
} as const;

export type DashboardTimeframe = keyof typeof dashboardTimeframes;

export async function getAdminDashboardMetrics(timeframe: DashboardTimeframe) {
  const now = new Date();
  const start = new Date(now.getTime() - dashboardTimeframes[timeframe] * 24 * 60 * 60 * 1000);
  const activeSubscription = { status: 'active', startDate: { lte: now }, endDate: { gt: now } };
  const beginningSubscriptions = {
    startDate: { lt: start },
    endDate: { gt: start },
    status: { in: ['active', 'cancelled', 'expired'] },
    OR: [{ cancelledAt: null }, { cancelledAt: { gte: start } }],
  };
  const completedInPeriod = {
    status: 'COMPLETED' as const,
    OR: [
      { completedAt: { gte: start, lte: now } },
      { completedAt: null, createdAt: { gte: start, lte: now } },
    ],
  };

  const [
    totalUsers, activeUsers, totalInstitutions, totalCourses, totalEnrollments,
    subscriptions, startingSubscriptions, cancellations, revenueByMethod,
    completedPayments, undatedPayments, enrollments, recentSubscriptions,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { lastLoginAt: { gte: start, lte: now } } }),
    prisma.institution.count(),
    prisma.course.count(),
    prisma.enrollment.count(),
    prisma.subscription.groupBy({
      by: ['tier', 'cycle'],
      where: activeSubscription,
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.subscription.count({ where: beginningSubscriptions }),
    prisma.subscription.count({
      where: {
        ...beginningSubscriptions,
        cancelledAt: { gte: start, lte: now },
      },
    }),
    prisma.transaction.groupBy({
      by: ['paymentMethod'],
      where: completedInPeriod,
      _sum: { amount: true },
      orderBy: { paymentMethod: 'asc' },
    }),
    prisma.transaction.findMany({
      where: { status: 'COMPLETED', completedAt: { not: null } },
      select: { id: true, amount: true, createdAt: true, completedAt: true, user: { select: { fullName: true } }, course: { select: { title: true } } },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      take: 8,
    }),
    prisma.transaction.findMany({
      where: { status: 'COMPLETED', completedAt: null },
      select: { id: true, amount: true, createdAt: true, completedAt: true, user: { select: { fullName: true } }, course: { select: { title: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 8,
    }),
    prisma.enrollment.findMany({
      select: { id: true, startedAt: true, student: { select: { user: { select: { fullName: true } } } }, course: { select: { title: true } } },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: 8,
    }),
    prisma.subscription.findMany({
      select: { id: true, createdAt: true, tier: true, user: { select: { fullName: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 8,
    }),
  ]);

  const tierCounts = new Map<string, number>();
  let mrr = 0;
  let activeSubscriptions = 0;
  for (const subscription of subscriptions) {
    const count = subscription._count._all;
    activeSubscriptions += count;
    tierCounts.set(subscription.tier, (tierCounts.get(subscription.tier) ?? 0) + count);
    mrr += (subscription._sum.amount ?? 0) / (subscription.cycle === 'ANNUAL' ? 12 : 1);
  }

  const activity = [
    ...[...completedPayments, ...undatedPayments].map((payment) => ({
      id: `payment-${payment.id}`,
      action: 'Payment completed',
      user: payment.user.fullName,
      detail: payment.course?.title ?? `MWK ${payment.amount.toLocaleString()}`,
      date: payment.completedAt ?? payment.createdAt,
      type: 'success',
    })),
    ...enrollments.map((enrollment) => ({
      id: `enrollment-${enrollment.id}`,
      action: 'Course enrollment',
      user: enrollment.student.user.fullName,
      detail: enrollment.course.title,
      date: enrollment.startedAt,
      type: 'info',
    })),
    ...recentSubscriptions.map((subscription) => ({
      id: `subscription-${subscription.id}`,
      action: 'Subscription created',
      user: subscription.user.fullName,
      detail: subscription.tier.replace(/_/g, ' '),
      date: subscription.createdAt,
      type: 'success',
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 8);

  return {
    totalUsers,
    activeUsers,
    totalInstitutions,
    totalCourses,
    totalEnrollments,
    activeSubscriptions,
    mrr,
    revenuePerSubscription: activeSubscriptions ? mrr / activeSubscriptions : 0,
    churnRate: startingSubscriptions ? cancellations / startingSubscriptions * 100 : 0,
    revenueByMethod: revenueByMethod.map((item) => ({
      method: item.paymentMethod,
      amount: item._sum.amount ?? 0,
    })),
    subscriptionsByTier: Array.from(tierCounts, ([tier, count]) => ({ tier, count })),
    recentActivity: activity,
  };
}

export type AdminDashboardMetrics = Awaited<ReturnType<typeof getAdminDashboardMetrics>>;
