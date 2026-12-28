'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import { VideoPlayer } from '@/components/features/content/video-player';
import { AudioPlayer } from '@/components/features/content/audio-player';
import { PDFViewer } from '@/components/features/content/pdf-viewer';
import { SlidesViewer } from '@/components/features/content/slides-viewer';
import { EmbedViewer } from '@/components/features/content/embed-viewer';
import { isYouTubeUrl } from '@/utils/helpers';
import { formatDuration } from '@/utils/formatters';
import {
  CheckCircle,
  Play,
  FileText,
  Clock,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ModuleInfo {
  id: string;
  title: string;
  contentType: string;
  duration?: number | null;
  order: number;
}

interface CourseInfo {
  id: string;
  title: string;
  modules: ModuleInfo[];
}

interface CurrentModuleInfo {
  id: string;
  title: string;
  contentType: string;
  contentUrl?: string | null;
  contentData?: any;
  duration?: number | null;
  thumbnailUrl?: string | null;
  embedCode?: string | null;
  order: number;
  quiz?: {
    id: string;
    title: string;
    timeLimit?: number | null;
    passingScore?: number | null;
    questions?: any[];
  } | null;
}

interface ModuleProgressInfo {
  completed: boolean;
  progress: number;
  timeSpent: number;
}

interface ContentViewerProps {
  course: CourseInfo;
  currentModule?: CurrentModuleInfo;
  moduleProgress: ModuleProgressInfo | null;
  moduleContent: any;
  enrollmentId: string;
  courseId: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const contentTypeIcons: Record<string, JSX.Element> = {
  VIDEO: <Play size={16} />,
  AUDIO: <Play size={16} />,
  TEXT: <FileText size={16} />,
  PDF: <FileText size={16} />,
  QUIZ: <FileText size={16} />,
  SLIDES: <FileText size={16} />,
  LINK: <FileText size={16} />,
  EMBED: <FileText size={16} />,
};

const getContentTypeLabel = (type: string): string => {
  return type.charAt(0) + type.slice(1).toLowerCase();
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function ContentViewer({
  course,
  currentModule,
  moduleProgress,
  moduleContent,
  enrollmentId,
  courseId,
}: ContentViewerProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const router = useRouter();

  // ------------------------------------------------------------------
  // Event handlers
  // ------------------------------------------------------------------

  const handleComplete = async () => {
    if (!currentModule || isCompleting) return;

    setIsCompleting(true);
    try {
      const response = await fetch(`/api/courses/${courseId}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moduleId: currentModule.id,
          completed: true,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to mark module as complete:', error);
      }

      router.refresh();
    } catch (err) {
      console.error('Failed to mark module as complete:', err);
    } finally {
      setIsCompleting(false);
    }
  };

  const handleNavigateModule = (moduleId: string) => {
    setIsMobileSidebarOpen(false);
    router.push(`/student/courses/${courseId}/learn?module=${moduleId}`);
  };

  const handlePrevious = () => {
    if (!currentModule) return;
    const currentIndex = course.modules.findIndex((m) => m.id === currentModule.id);
    if (currentIndex > 0) {
      handleNavigateModule(course.modules[currentIndex - 1].id);
    }
  };

  const handleNext = () => {
    if (!currentModule) return;
    const currentIndex = course.modules.findIndex((m) => m.id === currentModule.id);
    if (currentIndex < course.modules.length - 1) {
      handleNavigateModule(course.modules[currentIndex + 1].id);
    }
  };

  // ------------------------------------------------------------------
  // Derived state
  // ------------------------------------------------------------------

  const currentIndex = currentModule
    ? course.modules.findIndex((m) => m.id === currentModule.id)
    : -1;
  const canGoPrevious = currentIndex > 0;
  const canGoNext = currentIndex < course.modules.length - 1;
  const isCurrentModuleCompleted = moduleProgress?.completed || false;

  // ------------------------------------------------------------------
  // Content rendering
  // ------------------------------------------------------------------

  const renderContent = () => {
    if (!moduleContent) {
      return (
        <div className="flex items-center justify-center h-96">
          <p className="text-grey-medium">No content available for this module.</p>
        </div>
      );
    }

    switch (moduleContent.type) {
      case 'VIDEO': {
        const isYouTube = moduleContent.url && isYouTubeUrl(moduleContent.url);

        return (
          <div className="w-full">
            <div className="aspect-video w-full">
              <VideoPlayer
                url={moduleContent.url}
                poster={moduleContent.thumbnail}
                onComplete={handleComplete}
              />
            </div>
            {!isYouTube && (
              <div className="mt-4">
                <button
                  onClick={handleComplete}
                  disabled={isCompleting}
                  className="px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors disabled:opacity-50"
                >
                  {isCompleting ? 'Completing...' : 'Mark as Complete'}
                </button>
              </div>
            )}
          </div>
        );
      }

      case 'AUDIO':
        return (
          <div className="w-full">
            <AudioPlayer
              url={moduleContent.url}
            />
            <div className="mt-4">
              <button
                onClick={handleComplete}
                disabled={isCompleting}
                className="px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors disabled:opacity-50"
              >
                {isCompleting ? 'Completing...' : 'Mark as Complete'}
              </button>
            </div>
          </div>
        );

      case 'TEXT':
        return (
          <div className="prose max-w-none break-words prose-pre:overflow-x-auto prose-img:max-w-full sm:prose-lg">
            {moduleContent.format === 'HTML' ? (
              <div className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: moduleContent.content || '' }} />
            ) : (
              <div className="[&_p]:whitespace-pre-line">
                <ReactMarkdown>{moduleContent.content || ''}</ReactMarkdown>
              </div>
            )}
            {moduleContent.estimatedReadTime && (
              <p className="text-sm text-grey-medium mt-4">
                📖 Estimated read time: {moduleContent.estimatedReadTime} minutes
              </p>
            )}
            <div className="mt-4">
              <button
                onClick={handleComplete}
                disabled={isCompleting}
                className="px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors disabled:opacity-50"
              >
                {isCompleting ? 'Completing...' : 'Mark as Read'}
              </button>
            </div>
          </div>
        );

      case 'PDF':
        return (
          <div className="w-full">
            <PDFViewer
              url={moduleContent.url}
            />
            <div className="mt-4">
              <button
                onClick={handleComplete}
                disabled={isCompleting}
                className="px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors disabled:opacity-50"
              >
                {isCompleting ? 'Completing...' : 'Mark as Complete'}
              </button>
            </div>
          </div>
        );

      case 'SLIDES':
        return (
          <div className="w-full">
            <SlidesViewer
              url={moduleContent.url}
              embedCode={moduleContent.embedCode}
            />
            <div className="mt-4">
              <button
                onClick={handleComplete}
                disabled={isCompleting}
                className="px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors disabled:opacity-50"
              >
                {isCompleting ? 'Completing...' : 'Mark as Complete'}
              </button>
            </div>
          </div>
        );

      case 'LINK':
        return (
          <div className="bg-white rounded-xl p-6 shadow-md border border-grey-light">
            <h2 className="text-xl font-bold mb-2">
              {moduleContent.title || 'External Resource'}
            </h2>
            <p className="text-grey-dark mb-4">
              This content is hosted on an external website. Click the button below to
              access it.
            </p>
            <a
              href={moduleContent.url}
              target={moduleContent.isExternal ? '_blank' : '_self'}
              rel={moduleContent.isExternal ? 'noopener noreferrer' : undefined}
              className="inline-block px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors"
            >
              Open Resource
            </a>
            <div className="mt-4">
              <button
                onClick={handleComplete}
                disabled={isCompleting}
                className="px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors disabled:opacity-50"
              >
                {isCompleting ? 'Completing...' : 'Mark as Complete'}
              </button>
            </div>
          </div>
        );

      case 'EMBED':
        return (
          <div className="w-full">
            <EmbedViewer
              embedCode={moduleContent.embedCode || moduleContent.url}
              isResponsive={moduleContent.isResponsive}
            />
            <div className="mt-4">
              <button
                onClick={handleComplete}
                disabled={isCompleting}
                className="px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors disabled:opacity-50"
              >
                {isCompleting ? 'Completing...' : 'Mark as Complete'}
              </button>
            </div>
          </div>
        );

      case 'QUIZ':
        return (
          <div className="bg-white rounded-xl p-6 shadow-md border border-grey-light">
            <h2 className="text-xl font-bold mb-2">
              {moduleContent.title || 'Quiz'}
            </h2>
            {moduleContent.timeLimit && (
              <p className="text-grey-dark mb-2">
                Time Limit: {moduleContent.timeLimit} minutes
              </p>
            )}
            {moduleContent.passingScore !== undefined && (
              <p className="text-grey-dark mb-4">
                Passing Score: {moduleContent.passingScore}%
              </p>
            )}
            <a
              href={`/student/courses/${courseId}/quiz/${moduleContent.quizId}`}
              className="inline-block px-4 py-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors"
            >
              Start Quiz
            </a>
          </div>
        );

      default:
        return (
          <div className="p-4">
            <p className="text-grey-medium">
              Unsupported content type: {moduleContent.type}
            </p>
          </div>
        );
    }
  };

  // ------------------------------------------------------------------
  // Guard: no modules
  // ------------------------------------------------------------------

  if (!currentModule) {
    return (
      <div className="flex items-center justify-center h-96">
        <p className="text-grey-medium">No modules available for this course.</p>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------

  return (
    <div className="relative flex h-[70vh] min-h-[28rem] bg-grey-light md:h-[calc(100vh-12rem)]">
      {/* ── Sidebar ────────────────────────────────────────────── */}
      {isMobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close course content"
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}
      <div
        id="course-content-sidebar"
        className={`${
          isMobileSidebarOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'
        } fixed inset-y-0 left-0 z-50 flex w-80 max-w-[85vw] flex-col overflow-hidden border-r border-grey-light bg-white transition-transform duration-300 md:relative md:inset-auto md:z-auto md:max-w-none md:translate-x-0 md:transition-all ${
          isSidebarOpen ? 'md:visible md:w-80 md:shrink-0' : 'md:invisible md:w-0 md:border-r-0'
        }`}
      >
        <div className="p-4 border-b border-grey-light flex items-center justify-between">
          <h3 className="font-semibold text-navy">Course Content</h3>
          <button
            onClick={() => setIsMobileSidebarOpen(false)}
            aria-label="Close course content"
            className="rounded p-2 hover:bg-grey-light/50 md:hidden"
          >
            <X size={16} />
          </button>
          <button
            onClick={() => setIsSidebarOpen(false)}
            aria-label="Close course content"
            className="hidden rounded p-2 hover:bg-grey-light/50 md:block"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="p-2 space-y-1">
            {course.modules.map((module, index) => {
              const isCurrent = module.id === currentModule.id;
              const isCompleted =
                moduleProgress?.completed && module.id === currentModule.id;

              return (
                <button
                  key={module.id}
                  onClick={() => handleNavigateModule(module.id)}
                  className={`w-full flex items-center gap-3 p-3 rounded-lg text-left transition-all ${
                    isCurrent
                      ? 'bg-navy/10 border-l-2 border-navy'
                      : isCompleted
                      ? 'bg-green-50 hover:bg-green-100'
                      : 'hover:bg-grey-light/50'
                  }`}
                >
                  {/* Module number / check */}
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${
                      isCompleted
                        ? 'bg-green text-white'
                        : isCurrent
                        ? 'bg-navy text-white'
                        : 'bg-navy/10 text-navy'
                    }`}
                  >
                    {isCompleted ? (
                      <CheckCircle size={14} />
                    ) : (
                      <span className="text-xs font-medium">{index + 1}</span>
                    )}
                  </div>

                  {/* Module info */}
                  <div className="flex-1 min-w-0">
                    <p
                      className={`font-medium truncate text-sm ${
                        isCompleted
                          ? 'text-green-800'
                          : isCurrent
                          ? 'text-navy'
                          : 'text-navy'
                      }`}
                    >
                      {module.title}
                    </p>
                    <div className="flex items-center gap-2 mt-1 text-xs text-grey-medium">
                      {contentTypeIcons[module.contentType] || (
                        <FileText size={16} />
                      )}
                      <span>{getContentTypeLabel(module.contentType)}</span>
                      {module.duration && (
                        <span className="flex items-center gap-1">
                          <Clock size={12} />
                          {formatDuration(module.duration)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Completion indicator */}
                  {isCompleted && (
                    <CheckCircle size={16} className="text-green flex-shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Main content ───────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Header */}
        <div className="flex shrink-0 flex-col gap-3 border-b border-grey-light bg-white p-3 sm:p-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 w-full items-start gap-2 sm:gap-3 xl:w-auto xl:flex-1">
            <button
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Open course content"
              aria-controls="course-content-sidebar"
              aria-expanded={isMobileSidebarOpen}
              className="shrink-0 rounded p-2 hover:bg-grey-light/50 md:hidden"
            >
              <Menu size={20} />
            </button>
            {!isSidebarOpen && (
              <button
                onClick={() => setIsSidebarOpen(true)}
                aria-label="Open course content"
                aria-controls="course-content-sidebar"
                aria-expanded={isSidebarOpen}
                className="hidden shrink-0 rounded p-2 hover:bg-grey-light/50 md:block"
              >
                <Menu size={20} />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-base font-bold leading-snug text-navy sm:text-lg">{course.title}</h1>
              <p className="mt-1 break-words text-sm leading-snug text-grey-medium">{currentModule.title}</p>
            </div>
          </div>

          <div className="flex w-full items-center xl:w-auto xl:shrink-0">
            {isCurrentModuleCompleted ? (
              <span className="flex items-center gap-1 text-green text-sm">
                <CheckCircle size={16} />
                Completed
              </span>
            ) : (
              <button
                onClick={handleComplete}
                disabled={isCompleting}
                className="w-full rounded-lg bg-navy px-4 py-2 text-white transition-colors hover:bg-navy-light disabled:opacity-50 xl:w-auto"
              >
                {isCompleting ? 'Completing...' : 'Mark as Complete'}
              </button>
            )}
          </div>
        </div>

        {/* Content area */}
        <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-6">{renderContent()}</div>

        {/* Footer navigation */}
        <div className="bg-white border-t border-grey-light p-4 flex items-center justify-between">
          <button
            onClick={handlePrevious}
            disabled={!canGoPrevious}
            className="px-4 py-2 flex items-center gap-2 text-navy hover:bg-grey-light/50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <ChevronLeft size={16} />
            Previous
          </button>
          <button
            onClick={handleNext}
            disabled={!canGoNext}
            className="px-4 py-2 flex items-center gap-2 bg-navy text-white rounded-lg hover:bg-navy-light transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Next
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
