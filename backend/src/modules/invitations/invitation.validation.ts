import { z } from "zod";

export const id = z.string().regex(/^[a-f0-9]{24}$/i);
export const createSchema = z.strictObject({
    candidateId: id,
    assessmentId: id,
    expiresInHours: z.number().int().min(1).max(720).default(72)
});
export const filtersSchema = z.strictObject({
    candidateId: id.optional(),
    assessmentId: id.optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20)
});
export const verifySchema = z.strictObject({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/)
});

export type CreateInput = z.infer<typeof createSchema>;
export type Filters = z.infer<typeof filtersSchema>;
