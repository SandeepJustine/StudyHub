import prisma from '@/lib/utils/prisma';
import { AuthService } from '@/lib/auth/auth-service';

jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: { user: { updateMany: jest.fn() } },
}));
jest.mock('bcryptjs', () => ({
  __esModule: true,
  default: { hash: jest.fn().mockResolvedValue('hashed-password') },
}));
jest.mock('@/lib/email/email-service', () => ({ EmailService: jest.fn() }));

const updateMany = prisma.user.updateMany as jest.Mock;

beforeEach(() => {
  updateMany.mockReset();
});

it('atomically consumes an unexpired password reset token', async () => {
  updateMany.mockResolvedValue({ count: 1 });
  const before = Date.now();
  await expect(new AuthService().resetPassword('one-time-token', 'Example123')).resolves.toEqual({ reset: true });

  const argument = updateMany.mock.calls[0][0];
  expect(argument.where.passwordResetToken).toBe('one-time-token');
  expect(argument.where.passwordResetExpires.gt.getTime()).toBeGreaterThanOrEqual(before);
  expect(argument.data).toMatchObject({
    passwordHash: 'hashed-password',
    passwordResetToken: null,
    passwordResetExpires: null,
  });
});

it('rejects expired, invalid, and already-used tokens', async () => {
  updateMany.mockResolvedValue({ count: 0 });
  await expect(new AuthService().resetPassword('expired-token', 'Example123'))
    .rejects.toThrow('Invalid or expired reset token');
});

it('does not consume a token for an invalid password', async () => {
  await expect(new AuthService().resetPassword('one-time-token', 'weak'))
    .rejects.toThrow('Invalid password');
  expect(updateMany).not.toHaveBeenCalled();
});
