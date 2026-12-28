import { authOptions } from '@/lib/auth/auth-options';
import prisma from '@/lib/utils/prisma';
import bcrypt from 'bcryptjs';
import { isRecaptchaEnabled, verifyRecaptcha } from '@/lib/captcha';
import { POST } from '@/app/api/student/register/route';
import { AuthService } from '@/lib/auth/auth-service';
import { AppError, ValidationError } from '@/lib/utils/errors';

jest.mock('@next-auth/prisma-adapter', () => ({ PrismaAdapter: jest.fn() }));
jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: { user: { findUnique: jest.fn(), update: jest.fn() } },
}));
jest.mock('bcryptjs', () => ({ __esModule: true, default: { compare: jest.fn() } }));
jest.mock('@/lib/captcha', () => ({ isRecaptchaEnabled: jest.fn(), verifyRecaptcha: jest.fn() }));
jest.mock('@/lib/auth/auth-service', () => {
  const AuthService = jest.fn();
  AuthService.prototype.register = jest.fn();
  return { AuthService };
});
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) => ({ body, status: init?.status || 200 }),
  },
}));

const user = {
  id: 'student-1', email: 'student@example.com', fullName: 'Test Student',
  role: 'STUDENT', passwordHash: 'hash', lockedUntil: null, failedLoginAttempts: 0,
};

function authorize(index: number) {
  const provider = authOptions.providers[index];
  if (provider.type !== 'credentials' || !provider.options?.authorize) throw new Error('Missing credentials provider');
  const callback = provider.options.authorize;
  return (credentials: { email: string; password: string; recaptchaToken?: string }) =>
    callback(credentials, {} as Parameters<typeof callback>[1]);
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(isRecaptchaEnabled).mockReturnValue(true);
});

it('allows a student with a valid password without reCAPTCHA', async () => {
  jest.mocked(prisma.user.findUnique).mockResolvedValue(user as never);
  jest.mocked(bcrypt.compare).mockImplementation(async () => true);
  const result = await authorize(1)({ email: user.email, password: 'Example123' });
  expect(result).toMatchObject({ id: user.id, role: 'STUDENT' });
  expect(verifyRecaptcha).not.toHaveBeenCalled();
});

it('rejects other roles and invalid passwords on the student provider', async () => {
  jest.mocked(prisma.user.findUnique).mockResolvedValueOnce({ ...user, role: 'PLATFORM_ADMIN' } as never)
    .mockResolvedValueOnce(user as never);
  jest.mocked(bcrypt.compare).mockImplementation(async () => false);
  await expect(authorize(1)({ email: user.email, password: 'Example123' })).rejects.toThrow('Invalid email or password');
  expect(bcrypt.compare).not.toHaveBeenCalled();
  await expect(authorize(1)({ email: user.email, password: 'wrong' })).rejects.toThrow('Invalid email or password');
  expect(prisma.user.update).toHaveBeenCalled();
});

it('continues requiring reCAPTCHA on the website credentials provider', async () => {
  await expect(authorize(0)({ email: user.email, password: 'Example123' })).rejects.toThrow('reCAPTCHA verification is required');
  expect(prisma.user.findUnique).not.toHaveBeenCalled();
});

it('still verifies the website challenge before authenticating', async () => {
  jest.mocked(prisma.user.findUnique).mockResolvedValue(user as never);
  jest.mocked(bcrypt.compare).mockImplementation(async () => true);
  await authorize(0)({ email: user.email, password: 'Example123', recaptchaToken: 'token' });
  expect(verifyRecaptcha).toHaveBeenCalledWith('token');
});

it('forces student registration even if another role is supplied', async () => {
  const register = jest.mocked(AuthService.prototype.register).mockResolvedValue(user as never);
  const result = await POST({
    json: async () => ({ fullName: user.fullName, email: user.email, password: 'Example123', role: 'PLATFORM_ADMIN' }),
  } as Request);
  expect(result).toMatchObject({ status: 201, body: { success: true } });
  expect(register).toHaveBeenCalledWith({ fullName: user.fullName, email: user.email, password: 'Example123', role: 'STUDENT' });
});

it('rejects missing registration fields before calling the service', async () => {
  const result = await POST({ json: async () => ({ email: user.email }) } as Request);
  expect(result).toMatchObject({ status: 400 });
  expect(AuthService).not.toHaveBeenCalled();
});

it.each([
  [new AppError('Email already exists', 'EMAIL_EXISTS', 409), 409],
  [new ValidationError('Validation failed', { password: ['Invalid password'] }), 400],
])('returns registration service errors', async (error, status) => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.mocked(AuthService.prototype.register).mockRejectedValue(error);
  const result = await POST({
    json: async () => ({ fullName: user.fullName, email: user.email, password: 'Example123' }),
  } as Request);
  expect(result).toMatchObject({ status, body: { error: error.message } });
});
