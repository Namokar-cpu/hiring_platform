import { z } from "zod";

const objectIdSchema = z.string().regex(
    /^[a-fA-F0-9]{24}$/,
    "Invalid MongoDB ObjectId"
);

export const assessmentStatusSchema = z.enum([
    "draft",
    "published",
    "archived"
]);

export const sectionSchema = z.object({

    title: z.string()
        .trim()
        .min(2)
        .max(150),

    type: z.enum(["mcq", "coding"]),

    order: z.number()
        .int()
        .min(0)
        .max(100)

}).strict();


export const createAssessmentSchema = z.object({

    jobId: objectIdSchema,

    title: z.string()
        .trim()
        .min(3)
        .max(150),

    description: z.string()
        .trim()
        .max(5000)
        .optional(),

    instructions: z.string()
        .trim()
        .max(10000)
        .optional(),

    durationMinutes: z.number()
        .int()
        .min(5)
        .max(300),

    difficulty: z.enum([
        "beginner",
        "intermediate",
        "advanced"
    ]),

    skills: z.array(
        z.string().trim().min(1).max(100)
    ).min(1).max(50),

    sections: z.array(sectionSchema)
        .max(20)
        .refine(
            sections =>
                new Set(
                    sections.map(s => s.order)
                ).size === sections.length,
            "Section order must be unique"
        )
        .optional()

}).strict();


export const updateAssessmentSchema =
    createAssessmentSchema
        .omit({
            jobId: true,
            sections: true
        })
        .partial()
        .refine(
            data => Object.keys(data).length > 0,
            "At least one field is required"
        );


export const assessmentFiltersSchema = z.object({

    jobId: objectIdSchema.optional(),

    status: assessmentStatusSchema.optional(),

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
export const generateAssessmentSchema = createAssessmentSchema
    .omit({ sections: true })
    .partial({ title: true, skills: true })
    .extend({
        mcqCount: z.number().int().min(0).max(100).default(0),
        codingCount: z.number().int().min(0).max(100).default(0)
    })
    .refine(({ mcqCount, codingCount }) => {
        const total = mcqCount + codingCount;
        return total >= 1 && total <= 100;
    }, { message: "Request between 1 and 100 questions in total" });
