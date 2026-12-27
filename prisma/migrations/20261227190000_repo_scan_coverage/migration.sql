-- AlterTable
ALTER TABLE "repo" ADD COLUMN     "scanGapNotifiedAt" TIMESTAMP(3),
ADD COLUMN     "scanIssue" TEXT;
