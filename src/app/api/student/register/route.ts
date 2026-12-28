import { NextResponse } from 'next/server';
import { AuthService } from '@/lib/auth/auth-service';

export async function POST(req: Request) {
  try {
    const { email, password, fullName } = await req.json();
    if (typeof email !== 'string' || typeof password !== 'string' || typeof fullName !== 'string' ||
        !email || !password || !fullName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const user = await new AuthService().register({ email, password, fullName, role: 'STUDENT' });
    return NextResponse.json({ success: true, user }, { status: 201 });
  } catch (error: unknown) {
    console.error('Student registration error:', error);
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === 'EMAIL_EXISTS') {
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Email already exists' }, { status: 409 });
      }
      if (error.code === 'VALIDATION_ERROR') {
        return NextResponse.json({
          error: error instanceof Error ? error.message : 'Validation failed',
          details: 'errors' in error ? error.errors : undefined,
        }, { status: 400 });
      }
    }
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 });
  }
}
