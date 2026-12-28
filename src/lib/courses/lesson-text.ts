type LessonText = {
  content: string;
  format: 'HTML' | 'MARKDOWN';
};

export function getLessonText(contentData: unknown, fallback: string | null): LessonText {
  let value = contentData;

  // Module content may have been JSON-encoded more than once by older editors.
  for (let i = 0; i < 3 && typeof value === 'string'; i++) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed !== 'string' && (typeof parsed !== 'object' || parsed === null)) break;
      value = parsed;
    } catch {
      break;
    }
  }

  let format: unknown;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const data = value as { content?: unknown; format?: unknown };
    format = data.format;
    value = data.content;
  }

  const content = typeof value === 'string' && value ? value : fallback || '';
  const isHtml = format === 'HTML' ||
    (format !== 'MARKDOWN' && /<\/?[a-z][\w-]*(?:\s[^<>]*?)?\s*\/?>/i.test(content));

  return { content, format: isHtml ? 'HTML' : 'MARKDOWN' };
}
