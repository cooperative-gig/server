-- OTP delivery failures expire the unsent challenge; BLOCKED is not a schema status.
BEGIN;

UPDATE "public"."auth_otp_challenges"
SET "status" = 'EXPIRED'
WHERE "status"::text = 'BLOCKED';

ALTER TABLE "public"."auth_otp_challenges"
    ALTER COLUMN "status" DROP DEFAULT;

CREATE TYPE "public"."otp_status_new" AS ENUM ('PENDING', 'VERIFIED', 'EXPIRED');

ALTER TABLE "public"."auth_otp_challenges"
    ALTER COLUMN "status" TYPE "public"."otp_status_new"
    USING ("status"::text::"public"."otp_status_new");

ALTER TYPE "public"."otp_status" RENAME TO "otp_status_old";
ALTER TYPE "public"."otp_status_new" RENAME TO "otp_status";
DROP TYPE "public"."otp_status_old";

ALTER TABLE "public"."auth_otp_challenges"
    ALTER COLUMN "status" SET DEFAULT 'PENDING';

COMMIT;
