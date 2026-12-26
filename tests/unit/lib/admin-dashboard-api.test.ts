import { getServerSession } from 'next-auth';
import { getAdminDashboardMetrics } from '@/lib/analytics/admin-dashboard';
import { GET } from '@/app/api/admin/analytics/route';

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
jest.mock('@/lib/analytics/admin-analytics', () => ({
  AdminAnalyticsService: jest.fn().mockImplementation(() => ({
    getDashboardMetrics: jest.fn().mockResolvedValue({ legacy: true }),
  })),
}));
jest.mock('@/lib/analytics/admin-dashboard', () => ({
  dashboardTimeframes: { '7d': 7, '30d': 30, '90d': 90, '1y': 365 },
  getAdminDashboardMetrics: jest.fn(),
}));

const session = getServerSession as jest.Mock;
const getMetrics = getAdminDashboardMetrics as jest.Mock;
const request = (query: string) => ({ url: `http://localhost/api/admin/analytics${query}` } as Request);

beforeEach(() => {
  jest.clearAllMocks();
  session.mockResolvedValue({ user: { role: 'PLATFORM_ADMIN' } });
  getMetrics.mockResolvedValue({ totalUsers: 100 });
});

it('provides timeframe-specific dashboard data without changing the existing analytics response', async () => {
  const dashboard = await GET(request('?view=dashboard&timeframe=7d'));
  expect(await dashboard.json()).toEqual({ success: true, data: { totalUsers: 100 } });
  expect(getMetrics).toHaveBeenCalledWith('7d');

  const analytics = await GET(request('?timeframe=7d'));
  expect(await analytics.json()).toEqual({ success: true, data: { legacy: true } });
});

it('rejects invalid timeframes and unauthorized requests', async () => {
  expect((await GET(request('?view=dashboard&timeframe=invalid'))).status).toBe(400);
  session.mockResolvedValue({ user: { role: 'STUDENT' } });
  expect((await GET(request('?view=dashboard&timeframe=7d'))).status).toBe(403);
  expect(getMetrics).not.toHaveBeenCalled();
});
