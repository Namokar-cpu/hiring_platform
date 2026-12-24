import { z } from "zod";

import {
    CANDIDATE_STATUSES
} from "./candidate.types";


const objectIdSchema = z.string().regex(
    /^[a-fA-F0-9]{24}$/,
    "Invalid MongoDB ObjectId"
);


const optionalUrlSchema = z.union([
    z.string()
        .max(2048)
        .url()
        .refine(
            value => /^https?:\/\//i.test(value),
            "Only HTTP and HTTPS URLs are allowed"
        ),
    z.literal("")
]).optional();


// Create candidate validation

export const createCandidateSchema = z.object({

    jobId: objectIdSchema,

    name: z.string()
        .trim()
        .min(2)
        .max(100),

    email: z.string()
        .trim()
        .email()
        .max(254)
        .toLowerCase(),

    phone: z.union([
        z.string()
            .trim()
            .regex(
                /^\+?[0-9\s()-]{7,20}$/,
                "Invalid phone number"
            ),
        z.literal("")
    ]).optional(),

    location: z.string()
        .trim()
        .max(150)
        .optional(),

    experienceYears: z.number()
        .min(0)
        .max(60)
        .optional(),

    currentCompany: z.string()
        .trim()
        .max(150)
        .optional(),

    skills: z.array(
        z.string().trim().min(1).max(100)
    )
        .max(50)
        .optional(),

    resumeUrl: optionalUrlSchema,

    linkedinUrl: optionalUrlSchema,

    githubUrl: optionalUrlSchema

}).strict();


// Update candidate validation

export const updateCandidateSchema =
    createCandidateSchema
        .omit({
            jobId: true
        })
        .partial()
        .refine(
            data => Object.keys(data).length > 0,
            {
                message: "Provide at least one field to update"
            }
        );


// Update candidate status validation

export const updateCandidateStatusSchema =
    z.object({

        status: z.enum(CANDIDATE_STATUSES)

    }).strict();


// Candidate search and filtering

export const candidateFiltersSchema = z.object({

    jobId: objectIdSchema.optional(),

    status: z.enum(
        CANDIDATE_STATUSES
    ).optional(),

    search: z.string()
        .trim()
        .min(1)
        .max(100)
        .optional(),

    page: z.coerce.number()
        .int()
        .min(1)
        .max(10000)
        .default(1),

    limit: z.coerce.number()
        .int()
        .min(1)
        .max(100)
        .default(10)

}).strict();