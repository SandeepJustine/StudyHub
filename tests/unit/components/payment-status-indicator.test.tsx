import { render, screen } from '@testing-library/react';
import { PaymentStatusIndicator } from '@/components/features/payment/payment-status-indicator';
import { usePaymentStatus } from '@/hooks/usePaymentStatus';

jest.mock('@/hooks/usePaymentStatus', () => ({ usePaymentStatus: jest.fn() }));

it('does not report successful enrolment until a completed payment has an active enrolment', () => {
  const onStatusChange = jest.fn();
  const onVerified = jest.fn();
  const status: ReturnType<typeof usePaymentStatus> = {
    data: null,
    status: 'COMPLETED',
    transaction: {
      reference: 'payment-1',
      status: 'COMPLETED',
      paymentMethod: 'AIRTEL_MONEY',
      amount: 100,
      createdAt: '2026-01-01T00:00:00.000Z',
      providerRef: null,
      requiresAdminReview: false,
    },
    enrollmentStatus: 'not_enrolled',
    canVerify: false,
    isLoading: false,
    isVerifying: false,
    error: '',
    message: '',
    verify: jest.fn(),
    refresh: jest.fn(),
  };
  jest.mocked(usePaymentStatus).mockReturnValue(status);
  const { rerender } = render(
    <PaymentStatusIndicator courseId="course-1" onStatusChange={onStatusChange} onVerified={onVerified} />
  );

  expect(screen.getByText('Payment recorded, enrolment not active')).toBeInTheDocument();
  expect(screen.getByText(/Do not pay again/)).toBeInTheDocument();
  expect(onStatusChange).toHaveBeenLastCalledWith('COMPLETED', false);
  expect(onVerified).not.toHaveBeenCalled();

  jest.mocked(usePaymentStatus).mockReturnValue({
    ...status,
    enrollmentStatus: 'enrolled',
  });
  rerender(<PaymentStatusIndicator courseId="course-1" onStatusChange={onStatusChange} onVerified={onVerified} />);

  expect(onStatusChange).toHaveBeenLastCalledWith('COMPLETED', true);
  expect(onVerified).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Payment successful')).toBeInTheDocument();
});
