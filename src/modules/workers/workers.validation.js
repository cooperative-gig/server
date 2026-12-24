import { z } from "zod";

export const registerWorkerSchema = {
    body: z.strictObject({
        cooperativeId: z.uuid({
            error: "Invalid cooperative ID",
        }),

        serviceId: z.uuid({
            error: "Invalid service ID",
        }),

        fullName: z.string()
            .trim()
            .min(2, "Full name must contain at least 2 characters")
            .max(100, "Full name cannot exceed 100 characters"),

        phoneNumber: z.string()
            .trim()
            .regex(
                /^\+91[6-9]\d{9}$/,
                "Enter a valid Indian mobile number with +91."
            ),
    }),
};

const positiveIntegerQuery = z.string()
    .regex(/^[1-9]\d*$/, "Must be a positive integer")
    .transform(Number)
    .refine(Number.isSafeInteger, "Must be a safe integer");

const optionalUuidQuery = z.uuid({ error: "Invalid ID" }).optional();

export const listWorkersQuerySchema = z.strictObject({
    cooperativeId: z.uuid({ error: "Invalid cooperative ID" }),
    serviceId: optionalUuidQuery,
    search: z.string().trim().min(1).max(100).optional(),
    profileStatus: z.string().trim().min(1).max(50).optional(),
    accountStatus: z.enum(["ACTIVE", "SUSPENDED", "DISABLED"]).optional(),
    isAvailable: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
    page: positiveIntegerQuery.prefault("1"),
    limit: positiveIntegerQuery.refine((value) => value <= 100, "Limit cannot exceed 100").prefault("20"),
}).superRefine((query, context) => {
    // Prisma/PostgreSQL integer offsets are bounded to a signed 32-bit value.
    if (Number.isSafeInteger(query.page) && Number.isSafeInteger(query.limit) &&
        (query.page - 1) * query.limit > 2_147_483_647) {
        context.addIssue({ code: "custom", path: ["page"], message: "Pagination offset is too large" });
    }
});

export const listWorkersSchema = { query: listWorkersQuerySchema };
