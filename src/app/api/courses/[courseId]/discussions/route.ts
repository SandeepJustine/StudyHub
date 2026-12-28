import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/utils/prisma';
import { authorizeCourseDiscussions, discussionPage } from '@/lib/courses/discussion-access';

const pageSize = 20;
const author = { select: { fullName: true, avatar: true } } as const;
type Context = { params: Promise<{ courseId: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  try {
    const { courseId } = await params;
    const access = await authorizeCourseDiscussions(req, courseId);
    if (access instanceof NextResponse) return access;
    const page = discussionPage(req);
    if (page === null) return NextResponse.json({ error: 'Invalid page' }, { status: 400 });
    const items = await prisma.courseDiscussion.findMany({
      where: { courseId },
      select: { id: true, title: true, content: true, createdAt: true, author, _count: { select: { replies: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    });
    return NextResponse.json({ success: true, data: items.slice(0, pageSize), hasMore: items.length > pageSize }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Course discussions fetch error:', error);
    return NextResponse.json({ error: 'Failed to load discussions' }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: Context) {
  try {
    const { courseId } = await params;
    const access = await authorizeCourseDiscussions(req, courseId);
    if (access instanceof NextResponse) return access;
    let body: unknown;
    try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
    if (!body || typeof body !== 'object' || !('title' in body) || !('content' in body) ||
        typeof body.title !== 'string' || typeof body.content !== 'string' ||
        !body.title.trim() || body.title.trim().length > 140 || !body.content.trim() || body.content.trim().length > 10000) {
      return NextResponse.json({ error: 'A title and message are required' }, { status: 400 });
    }
    const item = await prisma.courseDiscussion.create({
      data: { courseId, authorId: access.userId, title: body.title.trim(), content: body.content.trim() },
      select: { id: true, title: true, content: true, createdAt: true, author, _count: { select: { replies: true } } },
    });
    return NextResponse.json({ success: true, data: item }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Course discussion create error:', error);
    return NextResponse.json({ error: 'Failed to create discussion' }, { status: 500 });
  }
}
