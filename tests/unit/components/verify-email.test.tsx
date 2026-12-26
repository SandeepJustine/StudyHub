import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import VerifyEmailPage from '@/app/(auth)/auth/verify-email/page';

jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('token=example-token'),
}));

it('verifies the email only after the user confirms', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
  render(<VerifyEmailPage />);
  expect(global.fetch).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
    '/api/auth/verify-email',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ token: 'example-token' }) }),
  ));
  expect(await screen.findByText('Email verified')).toBeInTheDocument();
});

it('shows a failure without claiming the email was verified', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'Invalid token' }) });
  render(<VerifyEmailPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t verify');
  expect(screen.queryByText('Email verified')).not.toBeInTheDocument();
});
