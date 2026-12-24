import { Router } from "express";
import { prisma } from "../../database/prisma.js";
import { sendSuccess } from "../../shared/utils/response.js";
import authRoutes from "../../modules/auth/auth.routes.js";
import workersRoutes from "../../modules/workers/workers.routes.js";

const router = Router();

router.use('/auth', authRoutes);

router.get('/health', (req, res) => {
    return sendSuccess(res, {
        code: 'HEALTH_CHECK_OK',
        message: 'Cooperative Gig API is running',
        meta: {
            version: 'v1',
            timestamp: new Date().toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata'
            }),
        },
    });
});

router.get('/health/db', async (req, res) => {
    await prisma.$queryRaw`SELECT 1`;

    return sendSuccess(res, {
        code: 'DATABASE_CONNECTED',
        message: 'Database connection is successful',
        meta: {
            version: 'v1',
            timestamp: new Date().toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata'
            }),
        },
    });
});

router.use('/', workersRoutes);

export default router;
