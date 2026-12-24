import { z } from "zod";
import { codingLanguages } from "./question.types";

const baseQuestionSchema = z.object({

    title: z.string()
        .trim()
        .min(3)
        .max(150),

    statement: z.string()
        .trim()
        .min(5)
        .max(20000),

    difficulty: z.enum([
        "beginner",
        "intermediate",
        "advanced"
    ]),

    skills: z.array(
        z.string().trim().min(1).max(100)
    ).min(1).max(20),

    marks: z.number()
        .int()
        .min(1)
        .max(100)

});

const mcqDataSchema = z.object({

    options: z.array(
        z.string().trim().min(1).max(2000)
    ).min(2).max(6),

    correctOptionIndex: z.number()
        .int()
        .min(0),

    explanation: z.string()
        .trim()
        .max(5000)
        .optional()

}).strict().superRefine((data, ctx) => {

    if (
        data.correctOptionIndex >=
        data.options.length
    ) {
        ctx.addIssue({
            code: "custom",
            path: ["correctOptionIndex"],
            message: "Correct option index is out of range"
        });
    }

    const normalizedOptions = data.options.map(
        option => option.toLowerCase()
    );

    if (
        new Set(normalizedOptions).size !==
        data.options.length
    ) {
        ctx.addIssue({
            code: "custom",
            path: ["options"],
            message: "Duplicate options are not allowed"
        });
    }
});


const codingDataSchema = z.object({

    inputFormat: z.string()
        .trim()
        .min(1)
        .max(5000),

    outputFormat: z.string()
        .trim()
        .min(1)
        .max(5000),

    constraints: z.array(
        z.string().trim().min(1).max(500)
    ).max(30).optional(),

    language: z.enum(codingLanguages),
    allowedLanguages: z.array(z.enum(codingLanguages)).min(1).max(codingLanguages.length).optional(),

    starterCode: z.string()
        .max(20000)
        .optional()

}).strict().refine(({ language, allowedLanguages }) =>
    !allowedLanguages || (allowedLanguages.includes(language) &&
        new Set(allowedLanguages).size === allowedLanguages.length),
    { path: ["allowedLanguages"], message: "Include the default language and remove duplicates" });


const mcqQuestionSchema = baseQuestionSchema.extend({

    type: z.literal("mcq"),

    mcq: mcqDataSchema

}).strict();


const codingQuestionSchema = baseQuestionSchema.extend({

    type: z.literal("coding"),

    coding: codingDataSchema

}).strict();


export const createQuestionSchema =
    z.discriminatedUnion("type", [
        mcqQuestionSchema,
        codingQuestionSchema
    ]);


export const updateQuestionSchema =
    createQuestionSchema;


export const questionFiltersSchema = z.object({

    type: z.enum([
        "mcq",
        "coding"
    ]).optional(),

    difficulty: z.enum([
        "beginner",
        "intermediate",
        "advanced"
    ]).optional(),

    status: z.enum([
        "active",
        "archived"
    ]).optional(),

    skill: z.string()
        .trim()
        .min(1)
        .max(100)
        .optional(),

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
