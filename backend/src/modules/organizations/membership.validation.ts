import { z } from "zod";

export const addMemberSchema = z.object({

    email: z.string()
        .trim()
        .email()
        .toLowerCase(),

    role: z.enum([
        "recruiter",
        "interviewer"
    ])

}).strict();

export const updateMemberSchema = z.object({

    role: z.enum([
        "recruiter",
        "interviewer"
    ])

}).strict();