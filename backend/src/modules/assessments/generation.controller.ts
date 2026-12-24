import type { RequestHandler } from "express";
import { AssessmentError } from "./assessment.service";
import { generateAssessmentSchema } from "./assessment.validation";
import { generateAssessment } from "./generation.service";

export const generate: RequestHandler = async (req, res, next) => {
    const parsed = generateAssessmentSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ success: false, message: "Validation failed", errors: parsed.error.issues });
        return;
    }
    try {
        const assessment = await generateAssessment(req.params.organizationId as string,
            req.user!.userId, parsed.data);
        res.status(201).json({ success: true, assessment });
    } catch (error) {
        if (error instanceof AssessmentError) {
            res.status(error.statusCode).json({ success: false, message: error.message });
            return;
        }
        next(error);
    }
};
