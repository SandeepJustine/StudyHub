'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Logo } from '@/components/ui/logo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

function VerifyEmail() {
  const token = useSearchParams().get('token');
  const [status, setStatus] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');

  const verify = async () => {
    if (!token || status === 'pending') return;
    setStatus('pending');
    try {
      const response = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data: { success?: boolean } = await response.json();
      if (!response.ok || data.success !== true) throw new Error('Verification failed');
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <Logo variant="full-color" size="lg" />
      <Card className="mt-8 w-full max-w-md" padding="lg">
        <CardHeader>
          <CardTitle>{status === 'success' ? 'Email verified' : 'Verify your email'}</CardTitle>
          <CardDescription>
            {status === 'success'
              ? 'Your email address has been verified.'
              : 'Confirm your email address to complete your account setup.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!token ? (
            <p role="alert">This verification link is missing its token.</p>
          ) : status === 'error' ? (
            <p role="alert">We couldn’t verify this link. It may be invalid or already used.</p>
          ) : null}
          {token && status !== 'success' ? (
            <Button fullWidth onClick={verify} disabled={status === 'pending'}>
              {status === 'pending' ? 'Verifying…' : 'Verify email'}
            </Button>
          ) : null}
          <Link className="block text-center text-sm text-red" href="/auth/login">Back to login</Link>
        </CardContent>
      </Card>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<p>Loading verification link…</p>}><VerifyEmail /></Suspense>;
}
