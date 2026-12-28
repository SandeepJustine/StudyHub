import { getServerSession } from 'next-auth';
import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { authOptions } from '@/lib/auth/auth-options';
import prisma from '@/lib/utils/prisma';
import { CourseDiscussions } from './course-discussions';

export const dynamic = 'force-dynamic';

export default async function InstructorDiscussionsPage({ params }: { params: Promise<{ courseId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'INSTRUCTOR') redirect('/auth/login');
  const { courseId } = await params;
  const course = await prisma.course.findFirst({
    where: { id: courseId, status: 'APPROVED', instructor: { userId: session.user.id } },
    select: { id: true, title: true },
  });
  if (!course) notFound();

  return (
    <div className="p-6 max-w-4xl space-y-6">
      <Link href={`/instructor/courses/${course.id}`} className="text-sm text-grey-medium">Back to course</Link>
      <h1 className="text-2xl font-bold text-navy">Discussions: {course.title}</h1>
      <p className="text-grey-dark">Only enrolled students and the course instructor can participate.</p>
      <CourseDiscussions courseId={course.id} />
    </div>
  );
}
