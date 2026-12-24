import { z } from "zod";


const isValidJSON = (value: string): boolean => {

    try {
        JSON.parse(value);
        return true;

    } catch {
        return false;
    }
};


const jsonStringSchema = z.string()
    .min(1)
    .max(20000)
    .refine(
        isValidJSON,
        "Value must contain valid JSON"
    );


const inputSchema = jsonStringSchema.refine(
    value => {
        try {
            return Array.isArray(JSON.parse(value));
        } catch {
            return false;
        }
    },
    "Input must be a JSON array of function arguments"
);


export const createTestCaseSchema = z.object({

    input: inputSchema,

    expectedOutput: jsonStringSchema,

    visibility: z.enum([
        "public",
        "hidden"
    ]),

    order: z.number()
        .int()
        .min(0)
        .max(999),

    explanation: z.string()
        .trim()
        .max(2000)
        .optional()

}).strict();


export const updateTestCaseSchema =
    createTestCaseSchema
        .partial()
        .refine(
            data => Object.keys(data).length > 0,
            "At least one field is required"
        );


export const testcaseFiltersSchema = z.object({

    visibility: z.enum([
        "public",
        "hidden"
    ]).optional(),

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