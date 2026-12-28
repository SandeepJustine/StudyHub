import { getLessonText } from '@/lib/courses/lesson-text';

describe('getLessonText', () => {
  it('preserves raw, encoded and structured Markdown with Unicode and line breaks', () => {
    const markdown = '# Mutu\n\nMawu **ofunika**\n- phunziro';
    for (const data of [markdown, JSON.stringify(markdown), JSON.stringify(JSON.stringify(markdown)), { content: markdown, format: 'MARKDOWN' }]) {
      expect(getLessonText(data, null)).toEqual({ content: markdown, format: 'MARKDOWN' });
    }
  });

  it('keeps legacy HTML and respects an explicit format', () => {
    expect(getLessonText({ content: '<h1>Title</h1><p>Text</p>' }, null)).toEqual({
      content: '<h1>Title</h1><p>Text</p>', format: 'HTML',
    });
    expect(getLessonText({ content: '<b>literal</b>', format: 'MARKDOWN' }, null).format).toBe('MARKDOWN');
    expect(getLessonText({ content: 'Plain text', format: 'HTML' }, null).format).toBe('HTML');
  });

  it('falls back only when text is missing rather than discarding raw text', () => {
    expect(getLessonText('A plain lesson', 'fallback').content).toBe('A plain lesson');
    expect(getLessonText(null, 'fallback').content).toBe('fallback');
    expect(getLessonText({}, null).content).toBe('');
  });
});
