import { createHmac, timingSafeEqual } from 'crypto';

const TTL_MS = 5 * 60 * 1000;

export interface PastPaperTokenPayload {
  paperId: string;
  userId: string;
  purpose: 'view';
  exp: number;
}

function secret(): string {
  const value = process.env.PAST_PAPER_TOKEN_SECRET || process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error('Missing token secret');
  return value;
}

function sign(body: string): string {
  return createHmac('sha256', secret()).update(body).digest('base64url');
}

export function createPastPaperViewToken(paperId: string, userId: string): string {
  const payload: PastPaperTokenPayload = {
    paperId,
    userId,
    purpose: 'view',
    exp: Date.now() + TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifyPastPaperViewToken(token: string): PastPaperTokenPayload | null {
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;

  const expected = sign(body);
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as PastPaperTokenPayload;
    if (payload.purpose !== 'view') return null;
    if (typeof payload.paperId !== 'string' || typeof payload.userId !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}