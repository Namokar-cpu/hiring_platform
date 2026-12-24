import { z } from "zod";

export const jobStatusSchema = z.enum([
    "draft",
    "published",
    "closed",
    "archived"
]);

export const createJobSchema = z.object({

    title: z.string().trim().min(2).max(150),

    description: z.string().trim().min(20).max(20000),

    department: z.string().trim().max(100).optional(),

    location: z.string().trim().max(150).optional(),

    employmentType: z.enum([
        "full-time",
        "part-time",
        "internship",
        "contract"
    ]),

    workMode: z.enum([
        "remote",
        "onsite",
        "hybrid"
    ]),

    requiredSkills: z.array(
        z.string().trim().min(1).max(100)
    ).min(1).max(50),

    preferredSkills: z.array(
        z.string().trim().min(1).max(100)
    ).max(50).optional(),

    experienceLevel: z.enum([
        "fresher",
        "junior",
        "mid-level",
        "senior",
        "lead"
    ]),

    minExperience: z.number()
        .min(0)
        .max(50)
        .optional(),

    openings: z.number()
        .int()
        .min(1)
        .max(10000)
        .optional()

}).strict();


export const updateJobSchema =
    createJobSchema.partial().refine(
        (data) => Object.keys(data).length > 0,
        "At least one field is required"
    );


export const updateJobStatusSchema = z.object({

    status: jobStatusSchema

}).strict();


export const jobFiltersSchema = z.object({

    status: jobStatusSchema.optional(),

    page: z.coerce.number()
        .int()
        .min(1)
        .max(100000)
        .default(1),

    limit: z.coerce.number()
        .int()
        .min(1)
        .max(100)
        .default(10)

}).strict();