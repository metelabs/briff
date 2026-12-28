-- CreateEnum
CREATE TYPE "ScanTokenScope" AS ENUM ('upload', 'read');

-- AlterTable
ALTER TABLE "scan_token" ADD COLUMN     "scope" "ScanTokenScope" NOT NULL DEFAULT 'upload';
