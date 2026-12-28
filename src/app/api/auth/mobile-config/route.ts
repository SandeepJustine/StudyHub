import { NextResponse } from 'next/server';
import { isRecaptchaEnabled } from '@/lib/captcha';

export const dynamic = 'force-dynamic';

export async function GET() {
  const enabled = isRecaptchaEnabled();
  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

  if (enabled && !siteKey) {
    return NextResponse.json(
      { error: 'Mobile sign-in is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  return NextResponse.json(
    { recaptchaSiteKey: enabled ? siteKey : null },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
