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
