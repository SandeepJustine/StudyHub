import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { AppError } from '@/lib/utils/errors';

const types = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
} as const;
type ProofType = keyof typeof types;

function proofDirectory() {
  const configured = process.env.PAYMENT_PROOF_DIR;
  if (!configured && process.env.NODE_ENV === 'production') {
    throw new AppError('Private payment proof storage is not configured', 'PROOF_STORAGE_UNAVAILABLE', 503);
  }
  const root = path.resolve(configured || path.join(process.cwd(), 'private', 'payment-proofs'));
  const publicDir = path.resolve(process.cwd(), 'public');
  const relative = path.relative(publicDir, root);
  if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) {
    throw new AppError('Payment proof storage must be outside public files', 'INVALID_PROOF_STORAGE', 500);
  }
  return root;
}

function isProofType(value: string): value is ProofType {
  return Object.prototype.hasOwnProperty.call(types, value);
}

export async function savePaymentProof(file: File) {
  if (!isProofType(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) {
    throw new AppError('Payment proof must be a JPEG, PNG or PDF under 5MB', 'INVALID_PROOF', 400);
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const valid = file.type === 'image/jpeg' ? bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) :
    file.type === 'image/png' ? bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) :
      bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  if (!valid || bytes.length !== file.size) throw new AppError('Invalid payment proof file', 'INVALID_PROOF', 400);
  const key = `${randomUUID()}${types[file.type]}`;
  const directory = proofDirectory();
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(directory, key), bytes, { flag: 'wx', mode: 0o600 });
  return { key, contentType: file.type };
}

export async function readPaymentProof(key: string) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|pdf)$/i.test(key)) throw new AppError('Invalid payment proof', 'INVALID_PROOF', 400);
  return fs.readFile(path.join(proofDirectory(), key));
}

export async function deletePaymentProof(key: string) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|pdf)$/i.test(key)) throw new AppError('Invalid payment proof', 'INVALID_PROOF', 400);
  await fs.unlink(path.join(proofDirectory(), key));
}
