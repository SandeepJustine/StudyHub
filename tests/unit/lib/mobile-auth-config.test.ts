import { GET } from '@/app/api/auth/mobile-config/route';
import { isRecaptchaEnabled } from '@/lib/captcha';

jest.mock('@/lib/captcha', () => ({ isRecaptchaEnabled: jest.fn() }));
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) => ({ body, status: init?.status || 200, headers: init?.headers }),
  },
}));

const originalSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

afterEach(() => {
  if (originalSiteKey === undefined) delete process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  else process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY = originalSiteKey;
  jest.resetAllMocks();
});

it('returns no challenge when reCAPTCHA is disabled', async () => {
  jest.mocked(isRecaptchaEnabled).mockReturnValue(false);
  const result = await GET();
  expect(result).toMatchObject({ status: 200, body: { recaptchaSiteKey: null } });
});

it('returns the public site key when enabled', async () => {
  jest.mocked(isRecaptchaEnabled).mockReturnValue(true);
  process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY = 'test-site-key';
  const result = await GET();
  expect(result).toMatchObject({ status: 200, body: { recaptchaSiteKey: 'test-site-key' } });
});

it('fails closed if the server requires reCAPTCHA but has no public key', async () => {
  jest.mocked(isRecaptchaEnabled).mockReturnValue(true);
  delete process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  const result = await GET();
  expect(result).toMatchObject({ status: 503 });
});
