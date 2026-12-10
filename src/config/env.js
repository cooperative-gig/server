import dotenv from 'dotenv';
dotenv.config();

export const env = {
    PORT: process.env.PORT || 5000,
    NODE_ENV: process.env.NODE_ENV || 'development',
    CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:3000',
    DATABASE_URL: process.env.DATABASE_URL,
    INITIAL_ADMIN_PHONE: process.env.INITIAL_ADMIN_PHONE || undefined,
    JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
    JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN,
    JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
    JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN,
    OTP_EXPIRES_IN: process.env.OTP_EXPIRES_IN,
    OTP_MAX_ATTEMPTS: process.env.OTP_MAX_ATTEMPTS,
    OTP_RESEND_COOLDOWN: process.env.OTP_RESEND_COOLDOWN,
    OTP_HASH_SECRET: process.env.OTP_HASH_SECRET,
    SMS_PROVIDER: process.env.SMS_PROVIDER || 'httpsms',
    HTTPSMS_API_URL: process.env.HTTPSMS_API_URL,
    HTTPSMS_API_KEY: process.env.HTTPSMS_API_KEY,
    HTTPSMS_FROM_PHONE: process.env.HTTPSMS_FROM_PHONE,
    TEXTBEE_API_URL: process.env.TEXTBEE_API_URL || 'https://api.textbee.dev/api/v1/gateway/send-sms',
    TEXTBEE_API_KEY: process.env.TEXTBEE_API_KEY,
    TEXTBEE_DEVICE_ID: process.env.TEXTBEE_DEVICE_ID,
    TEXTBEE_SIM_SLOT_INDEX: process.env.TEXTBEE_SIM_SLOT_INDEX,
};
