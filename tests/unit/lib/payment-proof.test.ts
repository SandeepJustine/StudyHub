import { promises as fs } from 'fs';
import path from 'path';
import { savePaymentProof } from '@/lib/courses/payment-proof';

jest.mock('fs', () => ({ promises: { mkdir: jest.fn(), writeFile: jest.fn(), readFile: jest.fn(), unlink: jest.fn() } }));
const originalDirectory = process.env.PAYMENT_PROOF_DIR;

afterEach(() => {
  if (originalDirectory === undefined) delete process.env.PAYMENT_PROOF_DIR;
  else process.env.PAYMENT_PROOF_DIR = originalDirectory;
  jest.clearAllMocks();
});

it('stores valid receipts outside the public directory with restrictive permissions', async () => {
  delete process.env.PAYMENT_PROOF_DIR;
  const bytes = Buffer.from('%PDF-1.7 example');
  const file = {
    type: 'application/pdf', size: bytes.length,
    arrayBuffer: async () => Uint8Array.from(bytes).buffer,
  } as File;
  const result = await savePaymentProof(file);
  expect(result.key).toMatch(/\.pdf$/);
  expect(fs.writeFile).toHaveBeenCalledWith(
    path.join(process.cwd(), 'private', 'payment-proofs', result.key), bytes, { flag: 'wx', mode: 0o600 },
  );
});

it('rejects spoofed receipts and public storage locations', async () => {
  const bytes = Buffer.from('not a PDF');
  const file = {
    type: 'application/pdf', size: bytes.length,
    arrayBuffer: async () => Uint8Array.from(bytes).buffer,
  } as File;
  await expect(savePaymentProof(file)).rejects.toThrow('Invalid payment proof file');
  process.env.PAYMENT_PROOF_DIR = path.join(process.cwd(), 'public', 'uploads');
  const valid = Buffer.from('%PDF-1.7 example');
  await expect(savePaymentProof({
    type: 'application/pdf', size: valid.length,
    arrayBuffer: async () => Uint8Array.from(valid).buffer,
  } as File)).rejects.toThrow('outside public');
  expect(fs.writeFile).not.toHaveBeenCalled();
});
