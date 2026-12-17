import { prisma } from "../../database/prisma.js";

export const createWorker = async (data) => {
    return prisma.worker.create({
        data
    });
};

export const findWorkerByPhone = async (phone) => {
    return prisma.worker.findUnique({
        where: { phone }
    });
};
