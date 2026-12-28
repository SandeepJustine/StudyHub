export function getCourseAuthCallback(search: string): string | null {
  const callback = new URLSearchParams(search).get('callbackUrl');
  return callback && /^\/student\/courses\/[a-zA-Z0-9_-]+$/.test(callback) ? callback : null;
}
