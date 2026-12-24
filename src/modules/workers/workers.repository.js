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

function escapeLikeSubstring(value) {
    return value.replace(/[\\%_]/g, "\\$&");
}

function buildWorkerListWhere({
    cooperativeId,
    serviceId,
    search,
    profileStatus,
    accountStatus,
    isAvailable,
}) {
    const where = { cooperativeId };

    if (serviceId !== undefined) where.serviceId = serviceId;
    if (profileStatus !== undefined) where.profileStatus = profileStatus;
    if (isAvailable !== undefined) where.isAvailable = isAvailable;
    if (accountStatus !== undefined) where.user = { accountStatus };

    if (search !== undefined) {
        const literalSearch = escapeLikeSubstring(search);
        where.OR = [
            { fullName: { contains: literalSearch, mode: "insensitive" } },
            { user: { phoneNumber: { contains: literalSearch } } },
        ];
    }

    return where;
}

const workerListSelection = {
    id: true,
    userId: true,
    cooperativeId: true,
    serviceId: true,
    fullName: true,
    profileStatus: true,
    isAvailable: true,
    joiningDate: true,
    user: {
        select: {
            phoneNumber: true,
            accountStatus: true,
        },
    },
};

export async function findWorkers({
    cooperativeId,
    serviceId,
    search,
    profileStatus,
    accountStatus,
    isAvailable,
    skip,
    take,
}, db = prisma) {
    const where = buildWorkerListWhere({
        cooperativeId,
        serviceId,
        search,
        profileStatus,
        accountStatus,
        isAvailable,
    });
    const [workers, total] = await Promise.all([
        db.worker.findMany({
            where,
            skip,
            take,
            orderBy: [{ joiningDate: "desc" }, { id: "asc" }],
            select: workerListSelection,
        }),
        db.worker.count({ where }),
    ]);

    return { workers, total };
}
