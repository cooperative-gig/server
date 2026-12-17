import crypto, { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

export function generateOtp() {
    return crypto.randomInt(0, 1_000_000)
        .toString()
        .padStart(6, '0');
}

export function hashOtp(otp) {
    return crypto
        .createHmac('sha256', env.OTP_HASH_SECRET)
        .update(otp)
        .digest('hex');
}

export function verifyOtpHash(otp, storedHash) {
    const submittedHash = hashOtp(otp);
    const submittedBuffer = Buffer.from(submittedHash, 'hex');
    const storedBuffer = Buffer.from(storedHash, 'hex');

    if (submittedBuffer.length !== storedBuffer.length || submittedBuffer.length === 0) {
        return false;
    }

    return timingSafeEqual(submittedBuffer, storedBuffer);
}
