import { access, mkdir, readdir, rename } from 'fs/promises';
import { join } from 'path';
import prisma from '../src/lib/utils/prisma';

const PUBLIC_DIR = join(process.cwd(), 'public', 'uploads', 'past-papers');
const PRIVATE_DIR = join(process.cwd(), 'private', 'uploads', 'past-papers');

const apply = process.argv.includes('--apply');

async function main() {
  await mkdir(PRIVATE_DIR, { recursive: true });

  const files = await readdir(PUBLIC_DIR).catch(() => [] as string[]);
  let moved = 0;
  for (const file of files) {
    const src = join(PUBLIC_DIR, file);
    const dest = join(PRIVATE_DIR, file);
    try {
      await access(dest);
      continue;
    } catch {
      // not present privately yet
    }
    if (!apply) {
      console.log(`would move ${file}`);
      continue;
    }
    await rename(src, dest);
    moved += 1;
  }

  const papers = await prisma.pastPaper.findMany({
    where: { fileUrl: { contains: '/uploads/past-papers/' } },
    select: { id: true, fileUrl: true },
  });

  let updated = 0;
  for (const paper of papers) {
    const filename = decodeURIComponent(paper.fileUrl.split('/').pop() || '');
    const newUrl = `/past-papers-files/${filename}`;
    if (newUrl === paper.fileUrl) continue;
    if (!apply) {
      console.log(`would update paper ${paper.id}`);
      continue;
    }
    await prisma.pastPaper.update({ where: { id: paper.id }, data: { fileUrl: newUrl } });
    updated += 1;
  }

  console.log(apply ? { moved, updated } : { dryRun: true, files: files.length, papers: papers.length });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});