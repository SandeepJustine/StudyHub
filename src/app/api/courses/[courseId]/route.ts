import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/auth-options';
import { courseService } from '@/lib/courses/course-service';

// Get course details
export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await params;
    const course = await courseService.getCourseById(courseId);

    if (course.status !== 'APPROVED') {
      return NextResponse.json({ error: 'Course not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        id: course.id,
        title: course.title,
        description: course.description,
        subject: course.subject,
        examBoard: course.examBoard,
        grade: course.grade,
        price: course.price,
        status: course.status,
        thumbnail: course.thumbnail,
        duration: course.duration,
        language: course.language,
        tags: course.tags,
        rating: course.rating,
        reviewsCount: course.reviewsCount,
        studentsCount: course.studentsCount,
        instructor: {
          id: course.instructor.id,
          bio: course.instructor.bio,
          expertise: course.instructor.expertise,
          isVerified: course.instructor.isVerified,
          coursesCount: course.instructor.coursesCount,
          studentsCount: course.instructor.studentsCount,
          rating: course.instructor.rating,
          user: {
            id: course.instructor.user.id,
            fullName: course.instructor.user.fullName,
            avatar: course.instructor.user.avatar,
          },
        },
        modules: course.modules.map(({ id, title, description, contentType, duration, isPreview, order }) => ({
          id, title, description, contentType, duration, isPreview, order,
        })),
      },
    });

  } catch (error: any) {
    if (error.message === 'Course not found') {
      return NextResponse.json({ error: 'Course not found' }, { status: 404 });
    }
    
    return NextResponse.json(
      { error: 'Failed to fetch course' },
      { status: 500 }
    );
  }
}

// Update course
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { courseId } = await params;
    const body = await req.json();
    const course = await courseService.updateCourse(
      courseId,
      session.user.id,
      body
    );

    return NextResponse.json({
      success: true,
      data: course,
    });

  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Failed to update course' },
      { status: 500 }
    );
  }
}

// Delete course
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { courseId } = await params;
    await courseService.archiveCourse(courseId, session.user.id);

    return NextResponse.json({
      success: true,
      message: 'Course archived',
    });

  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Failed to delete course' },
      { status: 500 }
    );
  }
}