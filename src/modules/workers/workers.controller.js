import * as workerService from "./workers.service.js";

export const registerWorker = async (req, res, next) => {
    try {
        const { cooperativeId, ...data } = req.validated.body;

        const worker = await workerService.registerWorker(
            cooperativeId,
            data
        );

        return res.status(201).json({
            success: true,
            message: "Worker registered successfully",
            data: worker
        });
    } catch (error) {
        next(error);
    }
};
