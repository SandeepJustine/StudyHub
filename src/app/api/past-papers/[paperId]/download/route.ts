import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/auth-options';
import prisma from '@/lib/utils/prisma';
import { getPastPaperAccess, servePastPaperFile } from '@/lib/past-papers/access';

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
    });

    if (!paper) {
      return NextResponse.json({ error: 'Past paper not found' }, { status: 404 });
    }

    const access = await getPastPaperAccess(session.user.id, session.user.role);
    if (!access.canDownload) {
      return NextResponse.json({ error: 'Upgrade to Premium to download past papers' }, { status: 403 });
    }

    return servePastPaperFile(paper, req, { inline: false });

  } catch (error) {
    console.error('Download error:', error);
    return NextResponse.json({ error: 'Failed to download past paper' }, { status: 500 });
  }
}
