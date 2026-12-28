import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CourseShareButton } from '@/components/features/course/course-share-button';

afterEach(() => {
  jest.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'clipboard');
});

it('shares the public course URL with the native share sheet', async () => {
  const share = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  render(<CourseShareButton courseId="course-1" title="Physics" />);
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  await waitFor(() => expect(share).toHaveBeenCalledWith({
    title: 'Physics', url: `${window.location.origin}/courses/course-1`,
  }));
});

it('copies the public link when native sharing is unavailable', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<CourseShareButton courseId="course-1" title="Physics" />);
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  expect(await screen.findByText('Course link copied.')).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/courses/course-1`);
});

it('provides a manual link when sharing fails and does not report cancellation as an error', async () => {
  const share = jest.fn().mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'))
    .mockRejectedValueOnce(new Error('Unavailable'));
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  render(<CourseShareButton courseId="course-1" title="Physics" />);
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
  expect(screen.queryByText(/Unable to share/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  expect(await screen.findByText(/Unable to share automatically/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: `${window.location.origin}/courses/course-1` })).toBeInTheDocument();
});

it('prevents sharing an unpublished course', () => {
  render(<CourseShareButton courseId="draft" title="Draft" disabled />);
  expect(screen.getByRole('button', { name: 'Share' })).toBeDisabled();
  expect(screen.getByText('Available when published.')).toBeInTheDocument();
});
