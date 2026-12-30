import { NextResponse } from 'next/server';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
import prisma from '@/lib/utils/prisma';
import { featureGating } from '@/lib/billing/feature-gating';

export interface PastPaperAccess {
  canView: boolean;
  canDownload: boolean;
}

export async function getPastPaperAccess(userId: string, role: string): Promise<PastPaperAccess> {
  if (role === 'STUDENT') {
    const [view, download] = await Promise.all([
      featureGating.checkAccess(userId, 'past_paper:view'),
      featureGating.checkAccess(userId, 'past_paper:download'),
    ]);
    return { canView: view.hasAccess, canDownload: download.hasAccess };
  }

  if (role === 'PLATFORM_ADMIN') {
    return { canView: true, canDownload: true };
  }

  const upload = await featureGating.checkAccess(userId, 'past_paper:upload');
  return { canView: upload.hasAccess, canDownload: upload.hasAccess };
}

export async function servePastPaperFile(
  paper: { title: string; fileUrl: string; contentType: string },
  req: Request,
  options: { inline: boolean },
): Promise<NextResponse> {
  const urlParts = paper.fileUrl.split('/');
  const filename = decodeURIComponent(urlParts[urlParts.length - 1] || '');
  const privatePath = join(process.cwd(), 'private', 'uploads', 'past-papers', filename);
  const publicPath = join(process.cwd(), 'public', 'uploads', 'past-papers', filename);
  // Files are stored outside `public/` and served only through the gated endpoints.
  const filePath = existsSync(privatePath) ? privatePath : publicPath;
  const contentType = paper.contentType || 'application/pdf';
  const isPdf = contentType.includes('pdf');
  const extension = isPdf ? 'pdf' : 'docx';
  const safeName = paper.title.replace(/[^a-z0-9.-]/gi, '-');

  try {
    const fileBuffer = await readFile(filePath);
    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `${options.inline ? 'inline' : 'attachment'}; filename="${safeName}.${extension}"`,
        'Content-Length': fileBuffer.length.toString(),
        'Cache-Control': 'private, max-age=0, must-revalidate',
      },
    });
  } catch {
    if (paper.fileUrl.startsWith('http')) {
      return NextResponse.redirect(paper.fileUrl);
    }
    const baseUrl = new URL(req.url).origin;
    return NextResponse.redirect(new URL(paper.fileUrl, baseUrl).toString());
  }
}

export async function getPastPaperOrNull(paperId: string) {
  return prisma.pastPaper.findUnique({ where: { id: paperId } });
}