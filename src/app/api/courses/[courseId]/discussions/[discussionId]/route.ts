import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/utils/prisma';
import { authorizeCourseDiscussions, discussionPage } from '@/lib/courses/discussion-access';

const pageSize = 50;
const author = { select: { fullName: true, avatar: true } } as const;
type Context = { params: Promise<{ courseId: string; discussionId: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  try {
    const { courseId, discussionId } = await params;
    const access = await authorizeCourseDiscussions(req, courseId);
    if (access instanceof NextResponse) return access;
    const page = discussionPage(req);
    if (page === null) return NextResponse.json({ error: 'Invalid page' }, { status: 400 });
    const discussion = await prisma.courseDiscussion.findFirst({
      where: { id: discussionId, courseId },
      select: { id: true, title: true, content: true, createdAt: true, author },
    });
    if (!discussion) return NextResponse.json({ error: 'Discussion not found' }, { status: 404 });
    const replies = await prisma.courseDiscussionReply.findMany({
      where: { discussionId },
      select: { id: true, content: true, createdAt: true, author },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    });
    return NextResponse.json({ success: true, data: { ...discussion, replies: replies.slice(0, pageSize) }, hasMore: replies.length > pageSize }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Course discussion fetch error:', error);
    return NextResponse.json({ error: 'Failed to load discussion' }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: Context) {
  try {
    const { courseId, discussionId } = await params;
    const access = await authorizeCourseDiscussions(req, courseId);
    if (access instanceof NextResponse) return access;
    const discussion = await prisma.courseDiscussion.findFirst({ where: { id: discussionId, courseId }, select: { id: true } });
    if (!discussion) return NextResponse.json({ error: 'Discussion not found' }, { status: 404 });
    let body: unknown;
    try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
    if (!body || typeof body !== 'object' || !('content' in body) || typeof body.content !== 'string' ||
        !body.content.trim() || body.content.trim().length > 10000) {
      return NextResponse.json({ error: 'A message is required' }, { status: 400 });
    }
    const reply = await prisma.courseDiscussionReply.create({
      data: { discussionId, authorId: access.userId, content: body.content.trim() },
      select: { id: true, content: true, createdAt: true, author },
    });
    return NextResponse.json({ success: true, data: reply }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Course discussion reply error:', error);
    return NextResponse.json({ error: 'Failed to add reply' }, { status: 500 });
  }
}
