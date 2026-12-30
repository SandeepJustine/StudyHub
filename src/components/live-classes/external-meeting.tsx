'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ExternalMeeting({ meetingLink, title, classId }: {
  meetingLink: string;
  title: string;
  classId?: string;
}) {
  const router = useRouter();
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState('');

  async function endClass() {
    if (!classId || ending) return;
    setEnding(true);
    setError('');
    try {
      const response = await fetch(`/api/instructor/live-classes/${encodeURIComponent(classId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ended' }),
      });
      if (!response.ok) throw new Error('Unable to end the class. Please try again.');
      router.push('/instructor/live-classes');
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to end the class.');
      setEnding(false);
    }
  }

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-xl font-bold text-navy">{title}</h1>
      <p className="text-sm text-grey-dark">
        This meeting is hosted by another provider. Open its meeting page or app to join.
      </p>
      <a href={meetingLink} target="_blank" rel="noopener noreferrer" className="inline-block px-4 py-3 bg-navy text-white rounded-lg">
        Open meeting
      </a>
      {classId && (
        <div>
          <button type="button" disabled={ending} onClick={() => void endClass()} className="px-4 py-2 border rounded-lg disabled:opacity-50">
            {ending ? 'Ending class…' : 'End class in StudyHub'}
          </button>
          <p className="text-sm text-grey-medium mt-2">Ending the class here does not end the provider meeting.</p>
        </div>
      )}
      {error && <p role="alert" className="text-red">{error}</p>}
    </div>
  );
}
