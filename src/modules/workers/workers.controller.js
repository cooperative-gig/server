import * as workerService from "./workers.service.js";
import { sendSuccess } from "../../shared/utils/response.js";

export const registerWorker = async (req, res) => {
    const worker = await workerService.registerWorker({
        ...req.validated.body,
        actorId: req.user.id,
    });

    return sendSuccess(res, {
        code: 'WORKER_REGISTERED',
        message: 'Worker registered successfully.',
        data: {
            id: worker.id,
            userId: worker.userId,
            cooperativeId: worker.cooperativeId,
            serviceId: worker.serviceId,
            fullName: worker.fullName,
            joiningDate: worker.joiningDate,
            profileStatus: worker.profileStatus,
            isAvailable: worker.isAvailable,
            availabilityStartTime: worker.availabilityStartTime,
            availabilityEndTime: worker.availabilityEndTime,
            requestedAt: worker.requestedAt,
            reviewedBy: worker.reviewedBy,
            reviewedAt: worker.reviewedAt,
            rejectionReason: worker.rejectionReason,
        },
        statusCode: 201,
    });
};
