import { prisma } from "../../database/prisma.js";

export const createWorker = async (data, tx = prisma) => {
    return tx.worker.create({
        data
    });
};

export const findWorkerByUserId = async (userId, tx = prisma) => {
    return tx.worker.findUnique({
        where: { userId }
    });
};
