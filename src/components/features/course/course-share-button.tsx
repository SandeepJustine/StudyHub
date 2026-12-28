'use client';

import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function CourseShareButton({
  courseId,
  title,
  disabled = false,
  size = 'lg',
}: {
  courseId: string;
  title: string;
  disabled?: boolean;
  size?: 'sm' | 'lg';
}) {
  const [message, setMessage] = useState('');
  const [manualUrl, setManualUrl] = useState('');

  const share = async () => {
    const url = `${window.location.origin}/courses/${encodeURIComponent(courseId)}`;
    setMessage('');
    setManualUrl('');

    try {
      if (navigator.share) {
        await navigator.share({ title, url });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setMessage('Course link copied.');
      } else {
        setMessage('Copy the course link below:');
        setManualUrl(url);
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setMessage('Unable to share automatically. Copy the course link below:');
      setManualUrl(url);
    }
  };

  return (
    <div className="min-w-0">
      <Button
        type="button"
        variant="outline"
        size={size}
        leftIcon={<Share2 size={16} />}
        onClick={share}
        disabled={disabled}
        title={disabled ? 'Publish this course before sharing it.' : undefined}
      >
        Share
      </Button>
      {disabled && <p className="mt-1 text-xs text-grey-dark">Available when published.</p>}
      <div aria-live="polite" className="mt-1 break-all text-xs text-grey-dark">
        {message}
        {manualUrl && <p><a className="underline" href={manualUrl}>{manualUrl}</a></p>}
      </div>
    </div>
  );
}
