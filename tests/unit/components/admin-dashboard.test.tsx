import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdminDashboardPage from '@/app/(admin)/admin/dashboard/page';

const metrics = {
  totalUsers: 100, activeUsers: 25, totalInstitutions: 3, totalCourses: 12,
  totalEnrollments: 40, activeSubscriptions: 4, mrr: 4400,
  revenuePerSubscription: 1100, churnRate: 20,
  revenueByMethod: [{ method: 'PAYCHANGU', amount: 5000 }],
  subscriptionsByTier: [{ tier: 'STUDENT_BASIC', count: 4 }],
  recentActivity: [],
};

it('pages through the latest ten payments and returns to the previous page after verification', async () => {
  let payments = Array.from({ length: 11 }, (_, i) => ({
    id: `id-${i}`, reference: `ref-${i}`, amount: 100, status: 'PENDING',
    user: { fullName: `Student ${i}` }, course: null,
  }));
  const fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/api/admin/analytics') {
      return { ok: true, json: async () => ({ success: true, data: metrics }) };
    }
    if (init?.method === 'POST') {
      const { transactionId } = JSON.parse(String(init.body));
      payments = payments.filter((payment) => payment.id !== transactionId);
      return { ok: true, json: async () => ({ success: true, data: { verified: true } }) };
    }
    const page = Number(url.searchParams.get('page'));
    const limit = Number(url.searchParams.get('limit'));
    return {
      ok: true,
      json: async () => ({
        data: payments.slice((page - 1) * limit, page * limit),
        pagination: { page, limit, total: payments.length, totalPages: Math.ceil(payments.length / limit) },
      }),
    };
  });
  global.fetch = fetchMock as jest.Mock;
  render(<AdminDashboardPage />);

  expect(await screen.findByText('Page 1 of 2 · 11 pending')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Verify' })).toHaveLength(10);
  expect(screen.getByText('25')).toBeInTheDocument();
  expect(screen.queryByText('+12.5%')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Week' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
    '/api/admin/analytics?view=dashboard&timeframe=7d', expect.anything(),
  ));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('Student 10')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Verify' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
  expect(await screen.findByText('Page 1 of 1 · 10 pending')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Payment verified successfully');
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
    '/api/admin/payments?page=2&limit=10', expect.anything(),
  ));
});

it('shows dashboard errors rather than fabricated zero metrics', async () => {
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes('analytics')) return { ok: false };
    return { ok: true, json: async () => ({ data: [], pagination: { page: 1, total: 0, totalPages: 0 } }) };
  }) as jest.Mock;
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  render(<AdminDashboardPage />);

  const alert = await screen.findByRole('alert');
  expect(within(alert).getByText('Failed to load dashboard statistics')).toBeInTheDocument();
  expect(screen.queryByText('MRR')).not.toBeInTheDocument();
  consoleError.mockRestore();
});
