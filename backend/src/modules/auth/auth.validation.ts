import { z } from "zod";

export const registerSchema = z.object({
    name: z.string().trim().min(2).max(100),

    email: z.string().trim().email().toLowerCase(),

    password: z.string().min(8).refine(
        (password) => Buffer.byteLength(password, "utf8") <= 72,
        "Password must not exceed 72 bytes"
    )
}).strict();

export const loginSchema = z.object({
    email: z.string().trim().email().toLowerCase(),

    password: z.string().min(1).refine(
        (password) => Buffer.byteLength(password, "utf8") <= 72,
        "Password must not exceed 72 bytes"
    )
}).strict();