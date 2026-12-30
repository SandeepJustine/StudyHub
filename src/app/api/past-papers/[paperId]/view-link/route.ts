import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/auth-options';
import prisma from '@/lib/utils/prisma';
import { getPastPaperAccess } from '@/lib/past-papers/access';
import { createPastPaperViewToken } from '@/lib/past-papers/token';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ paperId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { paperId } = await params;

    const paper = await prisma.pastPaper.findUnique({
      where: { id: paperId },
      select: { status: true },
    });

    if (!paper || paper.status !== 'APPROVED') {
      return NextResponse.json({ error: 'Past paper not found' }, { status: 404 });
    }

    const access = await getPastPaperAccess(session.user.id, session.user.role);
    if (!access.canView) {
      return NextResponse.json({ error: 'Upgrade to view past papers' }, { status: 403 });
    }

    const token = createPastPaperViewToken(paperId, session.user.id);

    return NextResponse.json({
      success: true,
      data: {
        url: `/past-papers/${paperId}/view?token=${token}`,
      },
    });

  } catch (error) {
    console.error('Past paper view link error:', error);
    return NextResponse.json({ error: 'Failed to create view link' }, { status: 500 });
  }
}
