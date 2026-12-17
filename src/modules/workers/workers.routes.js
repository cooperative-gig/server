import { Router } from "express";
import { registerWorker } from "./workers.controller.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { registerWorkerSchema } from "./workers.validation.js";

const router = Router();

router.post(
    "/workers", 
    validate(registerWorkerSchema),
    registerWorker
);

export default router;