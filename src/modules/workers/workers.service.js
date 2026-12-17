import * as workerRepository from "./workers.repository.js";
import { AppError } from "../../shared/errors/app-error.js";

const duplicateWorkerError = () =>
    new AppError("A worker with this phone number already exists.", {
        statusCode: 409,
        code: "WORKER_ALREADY_EXISTS"
    });

export const registerWorker = async (cooperativeId, data) => {
    const existingWorker = await workerRepository.findWorkerByPhone(
        data.phone
    );

    if (existingWorker) {
        throw duplicateWorkerError();
    }

    const now = new Date();

    try {
        return await workerRepository.createWorker({
            cooperativeId,
            serviceId: data.serviceId,
            fullName: data.fullName,
            phone: data.phone,
            joiningDate: now,
            profileStatus: "APPROVED",
            accountStatus: "INACTIVE",
            isAvailable: false,
            requestedAt: now
        });
    } catch (error) {
        if (error.code === "P2002") {
            throw duplicateWorkerError();
        }

        throw error;
    }
};