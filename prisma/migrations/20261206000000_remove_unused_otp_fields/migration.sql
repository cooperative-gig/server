-- The shared AuthOtpChallenge model no longer uses OTP purpose or request IP.
-- Drop the old indexes first, then remove their backing fields and enum.
DROP INDEX IF EXISTS "idx_otp_phone_purpose_created";
DROP INDEX IF EXISTS "idx_otp_request_ip_created";

ALTER TABLE "auth_otp_challenges"
    DROP COLUMN IF EXISTS "purpose",
    DROP COLUMN IF EXISTS "request_ip";

DROP TYPE IF EXISTS "otp_purpose";

CREATE INDEX IF NOT EXISTS "auth_otp_challenges_phone_number_created_at_idx"
    ON "auth_otp_challenges"("phone_number", "created_at");
