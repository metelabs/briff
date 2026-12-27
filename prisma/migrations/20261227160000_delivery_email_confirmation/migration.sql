-- AlterTable
ALTER TABLE "org_member" ADD COLUMN     "bulletinEmail" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "deliveryEmailNonce" TEXT,
ADD COLUMN     "deliveryEmailVerifiedAt" TIMESTAMP(3);

-- Addresses saved before confirmation existed keep getting mail.
UPDATE "user" SET "deliveryEmailVerifiedAt" = CURRENT_TIMESTAMP WHERE "deliveryEmail" IS NOT NULL;
