'use client';

import { useRouter } from 'next/navigation';
import { JitsiMeetingComponent } from '@/components/live-classes/jitsi-meeting';
import { ExternalMeeting } from '@/components/live-classes/external-meeting';

interface LiveClassJoinerProps {
  roomName: string;
  displayName: string;
  email: string;
  subject: string;
  meetingLink: string;
  external: boolean;
}

export function LiveClassJoiner({
  roomName,
  displayName,
  email,
  subject,
  meetingLink,
  external,
}: LiveClassJoinerProps) {
  const router = useRouter();

  const handleLeave = () => {
    router.push('/student/live-classes');
  };

  if (external) return <ExternalMeeting meetingLink={meetingLink} title={subject} />;

  return (
    <>
    <a href={meetingLink} target="_blank" rel="noopener noreferrer" className="inline-block p-2 text-navy underline">
      Open the same meeting outside StudyHub
    </a>
    <JitsiMeetingComponent
      roomName={roomName}
      displayName={displayName}
      email={email}
      subject={subject}
      isInstructor={false}
      onLeave={handleLeave}
    />
    </>
  );
}