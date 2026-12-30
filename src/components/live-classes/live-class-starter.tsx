'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { JitsiMeetingComponent } from '@/components/live-classes/jitsi-meeting';
import { ExternalMeeting } from '@/components/live-classes/external-meeting';

interface LiveClassStarterProps {
  roomName: string;
  displayName: string;
  email: string;
  subject: string;
  classId: string;
  meetingLink: string;
  external: boolean;
}

export function LiveClassStarter({
  roomName,
  displayName,
  email,
  subject,
  classId,
  meetingLink,
  external,
}: LiveClassStarterProps) {
  const router = useRouter();
  const [endError, setEndError] = useState('');

  const handleEnd = async () => {
    setEndError('');
    try {
      // Mark class as ended
      const response = await fetch(`/api/instructor/live-classes/${encodeURIComponent(classId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ended' }),
      });
      if (!response.ok) throw new Error('Failed to update class status');
    } catch (e) {
      console.error('Failed to update class status:', e);
      setEndError('Unable to end the class. Please try again.');
      return;
    }
    router.push('/instructor/live-classes');
  };

  const handleLeave = () => {
    router.push('/instructor/live-classes');
  };

  if (external) return <ExternalMeeting meetingLink={meetingLink} title={subject} classId={classId} />;

  return (
    <>
    {endError && (
      <div role="alert" className="p-3 text-red">
        {endError} <button type="button" className="underline" onClick={() => void handleEnd()}>Retry</button>
      </div>
    )}
    <a href={meetingLink} target="_blank" rel="noopener noreferrer" className="inline-block p-2 text-navy underline">
      Open the same meeting outside StudyHub
    </a>
    <JitsiMeetingComponent
      roomName={roomName}
      displayName={displayName}
      email={email}
      subject={subject}
      isInstructor={true}
      onEnd={handleEnd}
      onLeave={handleLeave}
    />
    </>
  );
}