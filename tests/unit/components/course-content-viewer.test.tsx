import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ContentViewer from '@/app/(student)/student/courses/[courseId]/learn/content-viewer';

const push = jest.fn();
const refresh = jest.fn();
const originalFetch = global.fetch;
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
jest.mock('react-markdown', () => ({
  __esModule: true,
  default: ({ children }: { children: string }) => <div data-testid="markdown">{children}</div>,
}));

const modules = [
  { id: 'one', title: 'First lesson', contentType: 'TEXT', order: 1 },
  { id: 'two', title: 'Second lesson', contentType: 'TEXT', order: 2 },
];
const props = {
  course: { id: 'course', title: 'Course', modules },
  currentModule: modules[0],
  moduleProgress: null,
  moduleContent: { type: 'TEXT', format: 'MARKDOWN', content: '# Title\n\nLesson text' },
  enrollmentId: 'enrollment',
  courseId: 'course',
};

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
});

afterEach(() => {
  global.fetch = originalFetch;
});

it('passes Markdown to the renderer and closes mobile navigation after selecting a lesson', () => {
  render(<ContentViewer {...props} />);
  expect(screen.getByTestId('markdown')).toHaveTextContent('# Title Lesson text');
  const openButton = screen.getAllByRole('button', { name: 'Open course content', hidden: true })[0];
  expect(openButton).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(openButton);
  expect(openButton).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: /Second lesson/ }));
  expect(push).toHaveBeenCalledWith('/student/courses/course/learn?module=two');
  expect(openButton).toHaveAttribute('aria-expanded', 'false');
});

it('renders existing HTML lessons as structured content', () => {
  render(<ContentViewer {...props} moduleContent={{ type: 'TEXT', format: 'HTML', content: '<h2>Topic</h2><p>Details</p>' }} />);
  expect(screen.getByRole('heading', { name: 'Topic' })).toBeInTheDocument();
  expect(screen.getByText('Details')).toBeInTheDocument();
});

it('gives embedded video a responsive aspect ratio', () => {
  render(<ContentViewer {...props} moduleContent={{ type: 'VIDEO', url: 'https://youtu.be/example' }} />);
  expect(screen.getByTitle('YouTube video player').parentElement?.parentElement).toHaveClass('aspect-video');
});

it('shows an empty state when a course has no modules', () => {
  render(<ContentViewer {...props} course={{ ...props.course, modules: [] }} currentModule={undefined} />);
  expect(screen.getByText('No modules available for this course.')).toBeInTheDocument();
});

it('marks a lesson complete from the header and shows its completed status', async () => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true });
  global.fetch = fetchMock;
  const { rerender } = render(<ContentViewer {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Mark as Complete' }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(fetchMock).toHaveBeenCalledWith('/api/courses/course/progress', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ moduleId: 'one', completed: true }),
  }));
  rerender(<ContentViewer {...props} moduleProgress={{ completed: true, progress: 100, timeSpent: 0 }} />);
  expect(screen.getByText('Completed')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mark as Complete' })).not.toBeInTheDocument();
});
