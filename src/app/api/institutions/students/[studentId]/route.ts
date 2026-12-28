import { NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth/with-auth';
import { InstitutionService } from '@/lib/institution/institution-service';
import { AppError } from '@/lib/utils/errors';

const institutionService = new InstitutionService();

// Get a single student
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  try {
    const user = await getCurrentUserFromRequest(req as any);
    if (!user || user.role !== 'SCHOOL_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const institutionId = searchParams.get('institutionId') || user.institutionId!;

    const { studentId } = await params;
    const student = await institutionService.getStudentById(
      institutionId,
      studentId
    );

    return NextResponse.json({ success: true, data: student });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json({ error: error.message || 'Failed to fetch student' }, { status });
  }
}

// Update a student
export async function PUT(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  try {
    const user = await getCurrentUserFromRequest(req as any);
    if (!user || user.role !== 'SCHOOL_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const institutionId = searchParams.get('institutionId') || user.institutionId!;

    const { studentId } = await params;
    const body = await req.json();
    const updated = await institutionService.updateStudent(
      institutionId,
      studentId,
      body
    );

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json({ error: error.message || 'Failed to update student' }, { status });
  }
}

// Delete a student
export async function DELETE(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  try {
    const user = await getCurrentUserFromRequest(req as any);
    if (!user || user.role !== 'SCHOOL_ADMIN' || !user.institutionId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const institutionId = searchParams.get('institutionId') || user.institutionId!;

    const { studentId } = await params;
    await institutionService.deleteStudent(
      institutionId,
      studentId
    );

    return NextResponse.json({ success: true, message: 'Student deleted successfully' });
  } catch (error: unknown) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Failed to delete student:', error);
    return NextResponse.json({ error: 'Failed to delete student' }, { status: 500 });
  }
}
