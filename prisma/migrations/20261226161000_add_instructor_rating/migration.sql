CREATE TABLE IF NOT EXISTS "InstructorRating" (
  "id" TEXT NOT NULL,
  "instructorId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" TEXT,
  "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InstructorRating_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InstructorRating_instructorId_studentId_key"
  ON "InstructorRating"("instructorId", "studentId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = '"InstructorRating"'::regclass
      AND conname = 'InstructorRating_instructorId_fkey'
  ) THEN
    ALTER TABLE "InstructorRating" ADD CONSTRAINT "InstructorRating_instructorId_fkey"
      FOREIGN KEY ("instructorId") REFERENCES "Instructor"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = '"InstructorRating"'::regclass
      AND conname = 'InstructorRating_studentId_fkey'
  ) THEN
    ALTER TABLE "InstructorRating" ADD CONSTRAINT "InstructorRating_studentId_fkey"
      FOREIGN KEY ("studentId") REFERENCES "Student"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
