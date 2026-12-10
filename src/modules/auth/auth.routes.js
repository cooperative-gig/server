import { Router } from 'express';
import { validate } from '../../middlewares/validate.middleware.js';
import { getMe, refreshToken, requestOtp, verifyOtp, logout } from './auth.controller.js';
import { requestOtpSchema, verifyOtpSchema } from './auth.validation.js';
import { protect } from '../../middlewares/auth.middleware.js';

const router = Router();

router.post('/otp/request', validate({ body: requestOtpSchema }), requestOtp);

router.post('/otp/verify', validate({ body: verifyOtpSchema }), verifyOtp);

router.get('/me', protect, getMe);

router.post('/refresh', refreshToken);

router.post('/logout', logout);

export default router;
