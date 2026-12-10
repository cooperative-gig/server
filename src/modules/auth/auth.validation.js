import { z } from 'zod';

const phoneNumberSchema = z.string()
    .trim()
    .regex(/^\+91[6-9]\d{9}$/, 'Enter a valid Indian mobile number with +91.');

export const requestOtpSchema = z.object({ phoneNumber: phoneNumberSchema });

export const verifyOtpSchema = z.object({
    phoneNumber: phoneNumberSchema,
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits.'),
});
