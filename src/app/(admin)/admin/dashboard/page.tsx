'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Activity, Building2, CheckCircle, Clock, CreditCard, DollarSign, GraduationCap, RefreshCw, Users } from 'lucide-react';
import type { AdminDashboardMetrics, DashboardTimeframe } from '@/lib/analytics/admin-dashboard';
import { formatCurrency, formatRelativeTime } from '@/utils/formatters';

type DashboardData = Omit<AdminDashboardMetrics, 'recentActivity'> & {
  recentActivity: Array<Omit<AdminDashboardMetrics['recentActivity'][number], 'date'> & { date: string }>;
};

interface PendingPayment {
  id: string;
  reference: string;
  amount: number;
  status: string;
  paymentMethod: string;
  metadata: { proofFileKey?: string } | null;
  user: { fullName: string };
  course: { title: string } | null;
}

interface PaymentPagination {
  page: number;
  total: number;
  totalPages: number;
}

const timeframes: Array<{ value: DashboardTimeframe; label: string }> = [
  { value: '7d', label: 'Week' },
  { value: '30d', label: 'Month' },
  { value: '90d', label: 'Quarter' },
  { value: '1y', label: 'Year' },
];

export default function AdminDashboardPage() {
  const [metrics, setMetrics] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState<DashboardTimeframe>('30d');
  const [pendingPayments, setPendingPayments] = useState<PendingPayment[]>([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaymentPagination>({ page: 1, total: 0, totalPages: 0 });
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);

  const fetchMetrics = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setMetricsError(null);
    try {
      const response = await fetch(`/api/admin/analytics?view=dashboard&timeframe=${timeframe}`, { signal });
      if (!response.ok) throw new Error('Failed to load dashboard statistics');
      const result = await response.json();
      setMetrics(result.data);
    } catch (error) {
      if (!signal?.aborted) {
        console.error('Failed to fetch dashboard statistics:', error);
        setMetricsError('Failed to load dashboard statistics');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [timeframe]);

  const fetchPendingPayments = useCallback(async (signal?: AbortSignal) => {
    setPaymentsLoading(true);
    setPaymentsError(null);
    try {
      const response = await fetch(`/api/admin/payments?page=${page}&limit=10`, { signal });
      if (!response.ok) throw new Error('Failed to load pending payments');
      const result: { data: PendingPayment[]; pagination: PaymentPagination } = await response.json();
      const lastPage = Math.max(1, result.pagination.totalPages);
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setPendingPayments(result.data);
      setPagination(result.pagination);
    } catch (error) {
      if (!signal?.aborted) {
        console.error('Failed to fetch pending payments:', error);
        setPaymentsError('Failed to load pending payments');
      }
    } finally {
      if (!signal?.aborted) setPaymentsLoading(false);
    }
  }, [page]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchMetrics(controller.signal);
    return () => controller.abort();
  }, [fetchMetrics]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPendingPayments(controller.signal);
    return () => controller.abort();
  }, [fetchPendingPayments]);

  const handleVerifyPayment = async (payment: PendingPayment) => {
    setVerifyingId(payment.id);
    setVerificationMessage(null);
    try {
      const response = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactionId: payment.id, reference: payment.reference }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Payment verification failed');
      setVerificationMessage(result.data.verified || result.data.status === 'COMPLETED'
        ? 'Payment verified successfully.'
        : 'Payment is still pending verification.');
      await Promise.all([fetchPendingPayments(), fetchMetrics()]);
    } catch (error) {
      setVerificationMessage(error instanceof Error ? error.message : 'Payment verification failed');
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex gap-2 flex-wrap">
          {timeframes.map(({ value, label }) => (
            <Button key={value} variant={timeframe === value ? 'primary' : 'ghost'} size="sm" onClick={() => setTimeframe(value)}>
              {label}
            </Button>
          ))}
        </div>
        <Button variant="ghost" size="sm" leftIcon={<RefreshCw size={16} />} onClick={() => { void fetchMetrics(); void fetchPendingPayments(); }}>
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }, (_, i) => <Card key={i}><CardContent className="p-6"><Skeleton className="h-16 w-full" /></CardContent></Card>)}
        </div>
      ) : metricsError || !metrics ? (
        <div className="flex items-center justify-between" role="alert">
          <p className="text-sm text-red">{metricsError || 'Dashboard statistics are unavailable'}</p>
          <Button variant="ghost" size="sm" onClick={() => void fetchMetrics()}>Retry</Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard title="MRR" value={formatCurrency(metrics.mrr)} detail="Current active subscriptions" icon={<DollarSign size={20} />} />
            <MetricCard title="Active Users" value={metrics.activeUsers.toLocaleString()} detail="Logged in during selected period" icon={<Users size={20} />} />
            <MetricCard title="MRR per Subscription" value={formatCurrency(metrics.revenuePerSubscription)} detail="Current active subscriptions" icon={<Activity size={20} />} />
            <MetricCard title="Estimated Subscription Churn" value={`${metrics.churnRate.toFixed(1)}%`} detail="Cancellations of subscriptions active at period start" icon={<Activity size={20} />} />
            <MetricCard title="Total Users" value={metrics.totalUsers.toLocaleString()} icon={<Users size={20} />} />
            <MetricCard title="Active Subscriptions" value={metrics.activeSubscriptions.toLocaleString()} icon={<CreditCard size={20} />} />
            <MetricCard title="Institutions" value={metrics.totalInstitutions.toLocaleString()} icon={<Building2 size={20} />} />
            <MetricCard title="Courses" value={metrics.totalCourses.toLocaleString()} detail={`${metrics.totalEnrollments.toLocaleString()} enrollments`} icon={<GraduationCap size={20} />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader><CardTitle>Completed Payments by Method</CardTitle></CardHeader>
              <CardContent>
                <p className="text-xs text-grey-medium mb-4">Completed transactions in the selected period</p>
                {metrics.revenueByMethod.length === 0 ? <p className="text-sm text-grey-medium">No completed payments in this period</p> : (
                  <div className="space-y-4">
                    {metrics.revenueByMethod.map(({ method, amount }) => (
                      <div key={method} className="flex items-center justify-between">
                        <span className="text-sm text-grey-dark">{method.replace(/_/g, ' ')}</span>
                        <span className="font-semibold text-navy">{formatCurrency(amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Active Subscription Distribution</CardTitle></CardHeader>
              <CardContent>
                {metrics.subscriptionsByTier.length === 0 ? <p className="text-sm text-grey-medium">No active subscriptions</p> : (
                  <div className="space-y-4">
                    {metrics.subscriptionsByTier.map(({ tier, count }) => (
                      <div key={tier}>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-grey-dark">{tier.replace(/_/g, ' ')}</span>
                          <span className="font-medium text-navy">{count}</span>
                        </div>
                        <div className="w-full bg-grey-light rounded-full h-2">
                          <div className="bg-navy rounded-full h-2" style={{ width: `${count / metrics.activeSubscriptions * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>Recent Activity</CardTitle></CardHeader>
            <CardContent>
              {metrics.recentActivity.length === 0 ? <p className="text-sm text-grey-medium">No recent activity</p> : (
                <div className="space-y-3">
                  {metrics.recentActivity.map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-2 border-b border-grey-light last:border-0">
                      <div>
                        <p className="text-sm font-medium text-grey-dark">{item.action}</p>
                        <p className="text-xs text-grey-medium">{item.user} • {item.detail}</p>
                      </div>
                      <span className="text-xs text-grey-medium">{formatRelativeTime(item.date)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock size={20} className="text-yellow-600" /> Pending Payments
            {pagination.total > 0 && <Badge variant="warning">{pagination.total}</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {verificationMessage && <p className="text-sm text-grey-dark mb-3" role="status">{verificationMessage}</p>}
          {paymentsLoading ? (
            <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
          ) : paymentsError ? (
            <div className="flex items-center justify-between py-4" role="alert">
              <p className="text-sm text-grey-dark">{paymentsError}</p>
              <Button variant="ghost" size="sm" onClick={() => void fetchPendingPayments()}>Retry</Button>
            </div>
          ) : pendingPayments.length === 0 ? (
            <div className="text-center py-6">
              <CheckCircle size={32} className="mx-auto text-green mb-2" />
              <p className="text-sm text-grey-medium">No pending payments</p>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {pendingPayments.map((payment) => (
                  <div key={payment.id} className="flex items-center justify-between gap-2 p-3 bg-grey-light/30 rounded-lg">
                    <div>
                      <p className="text-sm font-medium text-navy">{payment.user.fullName}</p>
                      <p className="text-xs text-grey-medium">{payment.course?.title || 'N/A'} • {formatCurrency(payment.amount)}</p>
                      <p className="text-xs text-grey-medium font-mono">{payment.reference}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="warning" size="sm">{payment.status}</Badge>
                      {payment.paymentMethod === 'MANUAL_PAYMENT' && payment.metadata?.proofFileKey && (
                        <a className="text-sm underline" href={`/api/admin/payments/${encodeURIComponent(payment.id)}/proof`}>Download proof</a>
                      )}
                      <Button variant="primary" size="sm" onClick={() => void handleVerifyPayment(payment)} disabled={verifyingId !== null}>
                        {verifyingId === payment.id ? 'Verifying...' : 'Verify'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 mt-4">
                <p className="text-sm text-grey-medium">
                  Page {pagination.page} of {pagination.totalPages} · {pagination.total} pending
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                  <Button variant="outline" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function MetricCard({ title, value, detail, icon }: { title: string; value: string; detail?: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm text-grey-medium">{title}</p>
          <span className="text-navy">{icon}</span>
        </div>
        <p className="text-2xl font-bold text-navy">{value}</p>
        {detail && <p className="text-xs text-grey-medium mt-1">{detail}</p>}
      </CardContent>
    </Card>
  );
}
