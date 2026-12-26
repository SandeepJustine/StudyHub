import prisma from '@/lib/utils/prisma';
import { InstitutionService } from '@/lib/institution/institution-service';

jest.mock('@/lib/utils/prisma', () => ({
  __esModule: true,
  default: { $transaction: jest.fn() },
}));
jest.mock('@/services/email-service', () => ({ emailService: {} }));

const transaction = prisma.$transaction as jest.Mock;
const service = new InstitutionService();

const models = [
  'parentLink', 'courseReview', 'instructorRating', 'assignmentSubmission',
  'studentExperiment', 'studentBadge', 'virtualLabAttempt', 'aIConversation',
  'jobApplication', 'enrollment', 'certificate', 'examAttempt', 'referral',
  'supportResponse', 'auditLog', 'eventRegistration', 'invoice', 'transaction',
  'paymentTransaction', 'visitorLog', 'institution',
] as const;

function makeTransaction() {
  const methods = () => ({
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  });
  return {
    ...Object.fromEntries(models.map((model) => [model, methods()])) as Record<typeof models[number], ReturnType<typeof methods>>,
    student: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'student', userId: 'user',
        user: { role: 'STUDENT', schoolAdmin: null, instructor: null, corporateClient: null, parent: null },
      }),
      delete: jest.fn().mockResolvedValue({}),
    },
    user: {
      create: jest.fn().mockResolvedValue({ id: 'anonymous' }),
      delete: jest.fn().mockResolvedValue({}),
    },
    forumThread: { count: jest.fn().mockResolvedValue(0), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    forumPost: { count: jest.fn().mockResolvedValue(0), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
}

beforeEach(() => transaction.mockReset());

it('deletes the school student and dependent records in a serializable transaction', async () => {
  const tx = makeTransaction();
  transaction.mockImplementation((callback) => callback(tx));

  await expect(service.deleteStudent('school', 'student')).resolves.toEqual({ success: true });

  expect(transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable', timeout: 30000 });
  expect(tx.student.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: 'student', institutionId: 'school' },
  }));
  for (const model of [
    'parentLink', 'courseReview', 'instructorRating', 'assignmentSubmission', 'studentExperiment',
    'studentBadge', 'virtualLabAttempt', 'aIConversation', 'jobApplication', 'enrollment',
    'certificate', 'examAttempt',
  ] as const) {
    expect(tx[model].deleteMany).toHaveBeenCalledWith({ where: { studentId: 'student' } });
    expect(tx[model].deleteMany.mock.invocationCallOrder[0])
      .toBeLessThan(tx.student.delete.mock.invocationCallOrder[0]);
  }
  expect(tx.student.delete.mock.invocationCallOrder[0]).toBeLessThan(tx.user.delete.mock.invocationCallOrder[0]);
  expect(tx.eventRegistration.updateMany).toHaveBeenCalledWith({
    where: { transaction: { userId: 'user' } }, data: { transactionId: null },
  });
  expect(tx.invoice.updateMany).toHaveBeenCalledWith({
    where: { transaction: { userId: 'user' } }, data: { transactionId: null },
  });
  expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: 'user' } });
  expect(tx.institution.updateMany).toHaveBeenCalledWith({
    where: { id: 'school', currentStudents: { gt: 0 } },
    data: { currentStudents: { decrement: 1 } },
  });
  expect(tx.user.create).not.toHaveBeenCalled();
});

it('preserves discussions and replies while anonymizing the deleted student', async () => {
  const tx = makeTransaction();
  tx.forumThread.count.mockResolvedValue(1);
  tx.forumPost.count.mockResolvedValue(1);
  transaction.mockImplementation((callback) => callback(tx));

  await service.deleteStudent('school', 'student');

  expect(tx.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    fullName: 'Deleted user', passwordHash: '!', role: 'STUDENT',
  }) });
  expect(tx.forumThread.updateMany).toHaveBeenCalledWith({
    where: { authorId: 'user' },
    data: { authorId: 'anonymous', title: '[Deleted]', content: '[Deleted]', tags: [] },
  });
  expect(tx.forumPost.updateMany).toHaveBeenCalledWith({
    where: { authorId: 'user' }, data: { authorId: 'anonymous', content: '[Deleted]' },
  });
});

it('rejects missing institutions, other schools, and accounts with another role', async () => {
  await expect(service.deleteStudent('', 'student')).rejects.toThrow('Institution is required');
  expect(transaction).not.toHaveBeenCalled();

  const tx = makeTransaction();
  transaction.mockImplementation((callback) => callback(tx));
  tx.student.findFirst.mockResolvedValueOnce(null);
  await expect(service.deleteStudent('other-school', 'student')).rejects.toThrow('Student not found');
  tx.student.findFirst.mockResolvedValueOnce({
    id: 'student', userId: 'user',
    user: { role: 'STUDENT', schoolAdmin: { id: 'admin' }, instructor: null, corporateClient: null, parent: null },
  });
  await expect(service.deleteStudent('school', 'student')).rejects.toThrow('another role');
  tx.student.findFirst.mockResolvedValueOnce({
    id: 'student', userId: 'user',
    user: { role: 'INSTRUCTOR', schoolAdmin: null, instructor: null, corporateClient: null, parent: null },
  });
  await expect(service.deleteStudent('school', 'student')).rejects.toThrow('another role');
  expect(tx.user.delete).not.toHaveBeenCalled();
});

it('propagates dependency deletion failures without deleting the user', async () => {
  const tx = makeTransaction();
  tx.enrollment.deleteMany.mockRejectedValue(new Error('database error'));
  transaction.mockImplementation((callback) => callback(tx));

  await expect(service.deleteStudent('school', 'student')).rejects.toThrow('database error');
  expect(tx.user.delete).not.toHaveBeenCalled();
  expect(tx.institution.updateMany).not.toHaveBeenCalled();
});
