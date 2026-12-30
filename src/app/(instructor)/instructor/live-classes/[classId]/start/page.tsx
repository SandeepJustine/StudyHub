import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/auth-options';
import { redirect } from 'next/navigation';
import prisma from '@/lib/utils/prisma';
import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { LiveClassStarter } from '@/components/live-classes/live-class-starter';
import { getMeetingLink } from '@/lib/live-classes/meeting-link';
import type { LiveClass } from '@prisma/client';

export const dynamic = 'force-dynamic';

export default async function StartLiveClassPage({ params }: { params: Promise<{ classId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect('/auth/login');
  if (session.user.role !== 'INSTRUCTOR') redirect(`/${session.user.role.toLowerCase()}/dashboard`);

  const { classId } = await params;

  let liveClass: LiveClass | null;
  try {
    liveClass = await prisma.liveClass.findFirst({
      where: { id: classId, instructor: { userId: session.user.id } },
    });
  } catch (error) {
    console.error('Failed to fetch live class:', error);
    return <div className="p-6" role="alert">Unable to load the class. Please try again.</div>;
  }

  if (!liveClass) {
    return (
      <div className="p-6 text-center">
        <AlertTriangle size={48} className="mx-auto text-yellow-500 mb-4" />
        <h2 className="text-xl font-bold text-navy">Class Not Found</h2>
        <Link href="/instructor/live-classes">
          <Button variant="primary" className="mt-3">Back to Live Classes</Button>
        </Link>
      </div>
    );
  }

  if (liveClass.status !== 'scheduled' && liveClass.status !== 'live') {
    return <div className="p-6">This class has ended or was cancelled. <Link href="/instructor/live-classes">Back to live classes</Link></div>;
  }
  let meetingLink: string;
  try {
    meetingLink = getMeetingLink(classId, liveClass.meetingLink);
  } catch {
    return <div className="p-6" role="alert">This class has an invalid meeting link. Contact support or schedule a new class.</div>;
  }
  if (liveClass.status === 'scheduled') {
    try {
      await prisma.liveClass.update({
        where: { id: classId },
        data: { status: 'live' },
      });
    } catch (error) {
      console.error('Failed to start live class:', error);
      return <div className="p-6" role="alert">Unable to start the class. Please try again.</div>;
    }
  }
  const roomName = `studyhub-class-${classId}`;
  const displayName = session.user.name || 'Instructor';

  return (
    <LiveClassStarter
      roomName={roomName}
      displayName={displayName}
      email={session.user.email || ''}
      subject={liveClass.title}
      classId={classId}
      meetingLink={meetingLink}
      external={Boolean(liveClass.meetingLink?.trim())}
    />
  );
}