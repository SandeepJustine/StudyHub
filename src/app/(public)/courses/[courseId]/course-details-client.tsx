'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CourseDetails } from '@/components/features/course/course-details';

interface Module {
  id: string;
  title: string;
  contentType: 'VIDEO' | 'AUDIO' | 'TEXT' | 'PDF' | 'QUIZ' | 'ASSIGNMENT';
  duration?: number;
  isPreview: boolean;
}

interface Review {
  id: string;
  studentName: string;
  rating: number;
  comment?: string;
  createdAt: Date;
}

interface Course {
  id: string;
  title: string;
  description?: string;
  subject: string;
  examBoard?: string;
  grade?: string;
  price: number;
  thumbnail?: string;
  rating: number;
  reviewsCount: number;
  studentsCount: number;
  duration: number;
  modulesCount: number;
  language: string;
  tags?: string[];
  publishedAt?: Date;
  instructor: {
    id: string;
    user: {
      fullName: string;
      avatar?: string;
      bio?: string;
    };
    rating: number;
    studentsCount: number;
    coursesCount: number;
  };
  modules: Module[];
  reviews?: Review[];
}

interface PublicCourseDetailsProps {
  course: Course;
  userRole?: string;
  shareEnabled: boolean;
}

export function PublicCourseDetails({ course, userRole, shareEnabled }: PublicCourseDetailsProps) {
  const router = useRouter();
  const [message, setMessage] = useState('');

  const handleEnroll = () => {
    const coursePath = `/student/courses/${encodeURIComponent(course.id)}`;
    if (userRole === 'STUDENT') {
      router.push(coursePath);
    } else if (userRole) {
      setMessage('Sign in with a student account to enroll in this course.');
    } else {
      router.push(`/auth/register?role=student&callbackUrl=${encodeURIComponent(coursePath)}`);
    }
  };

  return (
    <>
      {message && <p role="status" className="mb-4 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800">{message}</p>}
      <CourseDetails
        course={course}
        enrollmentStatus="not_enrolled"
        enrollmentProgress={0}
        onEnroll={handleEnroll}
        onContinue={handleEnroll}
        onStartModule={handleEnroll}
        shareEnabled={shareEnabled}
      />
    </>
  );
}
