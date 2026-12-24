import { Router } from "express";
import { listWorkers, registerWorker } from "./workers.controller.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { listWorkersSchema, registerWorkerSchema } from "./workers.validation.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { AppError } from "../../shared/errors/app-error.js";

const router = Router();

const requireWorkerAuthorization = (req, res, next) => next(new AppError(
    'Cooperative administrator authorization is not available.',
    { statusCode: 503, code: 'WORKER_AUTHORIZATION_UNAVAILABLE', expose: true },
));

router.get(
    "/workers",
    protect,
    validate(listWorkersSchema),
    requireWorkerAuthorization,
    listWorkers,
);

router.post(
    "/workers", 
    protect,
    validate(registerWorkerSchema),
    requireWorkerAuthorization,
    registerWorker
);

export default router;
