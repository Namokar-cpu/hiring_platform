import { z } from "zod";

const optionalUrl = z.string()
    .url()
    .refine(
        (url) => /^https?:\/\//i.test(url),
        "Only HTTP and HTTPS URLs are allowed"
    )
    .or(z.literal(""))
    .optional();

export const createOrganizationSchema = z.object({

    name: z.string().trim().min(2).max(100),

    description: z.string().trim().max(1000).optional(),

    website: optionalUrl,

    industry: z.string().trim().max(100).optional(),

    logo: optionalUrl

}).strict();

export const updateOrganizationSchema =
    createOrganizationSchema.partial().refine(
        (data) => Object.keys(data).length > 0,
        "At least one field is required"
    );