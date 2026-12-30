import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/auth-options';
import prisma from '@/lib/utils/prisma';
import { getPastPaperAccess, servePastPaperFile } from '@/lib/past-papers/access';
import { verifyPastPaperViewToken } from '@/lib/past-papers/token';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ paperId: string }> }
) {
  try {
    const { paperId } = await params;

    const token = new URL(req.url).searchParams.get('token');
    if (token) {
      const payload = verifyPastPaperViewToken(token);
      if (!payload || payload.paperId !== paperId) {
        return NextResponse.json({ error: 'Invalid or expired link' }, { status: 403 });
      }
    } else {
      const session = await getServerSession(authOptions);
      if (!session?.user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }

      const access = await getPastPaperAccess(session.user.id, session.user.role);
      if (!access.canView) {
        return NextResponse.json({ error: 'Upgrade to view past papers' }, { status: 403 });
      }
    }

    const paper = await prisma.pastPaper.findUnique({
      where: { id: paperId },
    });

    if (!paper) {
      return NextResponse.json({ error: 'Past paper not found' }, { status: 404 });
    }

    return servePastPaperFile(paper, req, { inline: true });

  } catch (error) {
    console.error('View past paper error:', error);
    return NextResponse.json({ error: 'Failed to view past paper' }, { status: 500 });
  }
}
