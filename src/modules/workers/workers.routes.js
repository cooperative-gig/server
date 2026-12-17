import { Router } from "express";
import { registerWorker } from "./workers.controller.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { registerWorkerSchema } from "./workers.validation.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { AppError } from "../../shared/errors/app-error.js";

const router = Router();

router.post(
    "/workers", 
    protect,
    validate(registerWorkerSchema),
    (req, res, next) => next(new AppError(
        'Cooperative administrator authorization is not available.',
        { statusCode: 503, code: 'WORKER_AUTHORIZATION_UNAVAILABLE', expose: true },
    )),
    registerWorker
);

export default router;
