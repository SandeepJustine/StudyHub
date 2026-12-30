export type MeetingProvider = 'jitsi' | 'google-meet' | 'teams' | 'other';

export function validateMeetingLink(value: unknown, provider?: unknown): string | null {
  if (provider !== undefined && !['jitsi', 'google-meet', 'teams', 'other'].includes(String(provider))) {
    throw new Error('Choose a valid meeting provider.');
  }
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new Error('Enter a valid HTTPS meeting link.');
  }
  const link = typeof value === 'string' ? value.trim() : '';
  if (!link) {
    if (provider && provider !== 'jitsi') throw new Error('A meeting link is required for this provider.');
    return null;
  }
  if (provider === 'jitsi') throw new Error('The StudyHub classroom does not use a custom meeting link.');
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new Error('Enter a valid HTTPS meeting link.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Enter a valid HTTPS meeting link without credentials.');
  }
  const host = url.hostname.toLowerCase();
  if (provider === 'google-meet' && host !== 'meet.google.com') {
    throw new Error('Enter a Google Meet link from meet.google.com.');
  }
  if (provider === 'teams' && !['teams.microsoft.com', 'teams.live.com', 'teams.microsoft.us', 'teams.cloud.microsoft'].includes(host)) {
    throw new Error('Enter a Microsoft Teams meeting link.');
  }
  return link;
}

export function getMeetingLink(classId: string, meetingLink: string | null | undefined): string {
  const link = validateMeetingLink(meetingLink);
  if (link) return link;
  const domain = process.env.NEXT_PUBLIC_JITSI_DOMAIN || 'conference.savingword.org';
  const base = new URL(`https://${domain}`);
  if (base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('The Jitsi domain is invalid.');
  }
  return `${base.origin}/studyhub-class-${encodeURIComponent(classId)}`;
}
