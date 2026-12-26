import prisma from '@/lib/utils/prisma';
import { EmailService as DirectEmailService } from '@/services/email-service';
import { EmailService } from '@/lib/email/email-service';
import { createTransport } from 'nodemailer';

jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: { user: { findUnique: jest.fn() } },
}));
jest.mock('@/lib/notifications/notification-service', () => ({
  NotificationService: jest.fn(),
}));
jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail: jest.fn() })),
}));
jest.mock('@react-email/render', () => ({ render: jest.fn() }));
jest.mock('@/emails/welcome', () => ({ WelcomeEmail: jest.fn() }));

const findUser = prisma.user.findUnique as jest.Mock;
const originalUrl = process.env.NEXT_PUBLIC_URL;

beforeEach(() => {
  process.env.NEXT_PUBLIC_URL = 'https://studyhub.example';
  findUser.mockResolvedValue({ fullName: 'Test Student', email: 'student@example.com' });
});

afterEach(() => {
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
  else process.env.NEXT_PUBLIC_URL = originalUrl;
  jest.restoreAllMocks();
  findUser.mockReset();
});

it.each([
  ['sendPasswordResetEmail', '/auth/reset-password?token=example%2Btoken'],
  ['sendVerificationEmail', '/auth/verify-email?token=example%2Btoken'],
] as const)('sends %s through the existing SMTP sender', async (method, path) => {
  const send = jest.spyOn(DirectEmailService.prototype, 'sendEmail').mockResolvedValue(true);
  await new EmailService()[method]('user-1', 'example+token');
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    to: 'student@example.com',
    html: expect.stringContaining(`https://studyhub.example${path}`),
  }));
});

it('surfaces a delivery failure', async () => {
  jest.spyOn(DirectEmailService.prototype, 'sendEmail').mockResolvedValue(false);
  await expect(new EmailService().sendPasswordResetEmail('user-1', 'example-token'))
    .rejects.toThrow('Failed to send password reset email');
});

it('passes the reset message to the SMTP transport', async () => {
  const transport = jest.mocked(createTransport).mock.results[0].value;
  const sendMail = transport.sendMail as jest.Mock;
  sendMail.mockResolvedValue({ messageId: 'message-1' });
  jest.spyOn(console, 'log').mockImplementation(() => {});

  await new EmailService().sendPasswordResetEmail('user-1', 'example-token');
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
    to: 'student@example.com',
    html: expect.stringContaining('https://studyhub.example/auth/reset-password?token=example-token'),
  }));
});
