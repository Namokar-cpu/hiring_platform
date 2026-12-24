import { z } from "zod";

const objectIdSchema = z.string()
    .regex(
        /^[a-fA-F0-9]{24}$/,
        "Invalid MongoDB ObjectId"
    )
    .transform(id => id.toLowerCase());


export const createSectionSchema = z.object({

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


export const updateSectionSchema = z.object({

    title: z.string()
        .trim()
        .min(2)
        .max(150)
        .optional(),

    order: z.number()
        .int()
        .min(0)
        .max(100)
        .optional()

}).strict().refine(
    data => Object.keys(data).length > 0,
    "At least one field is required"
);


const questionIdsSchema = z.array(
    objectIdSchema
)
    .min(1)
    .max(100)
    .refine(
        ids => new Set(ids).size === ids.length,
        "Duplicate question IDs are not allowed"
    );


export const assignQuestionsSchema = z.object({

    questionIds: questionIdsSchema

}).strict();


export const reorderQuestionsSchema = z.object({

    questionIds: questionIdsSchema

}).strict();