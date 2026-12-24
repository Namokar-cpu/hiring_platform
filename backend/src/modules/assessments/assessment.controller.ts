import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    createAssessment,
    getAssessments,
    getAssessmentById,
    updateAssessment,
    archiveAssessment,
    AssessmentError
} from "./assessment.service";

import {
    createAssessmentSchema,
    updateAssessmentSchema,
    assessmentFiltersSchema
} from "./assessment.validation";


const handleError = (
    error: unknown,
    res: Response,
    next: NextFunction
): void => {

    if (error instanceof AssessmentError) {
        res.status(error.statusCode).json({
            success: false,
            message: error.message
        });
        return;
    }

    next(error);
};


// Create assessment
export const create = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = createAssessmentSchema.safeParse(
            req.body
        );

        if (!result.success) {
            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });
            return;
        }

        const assessment = await createAssessment(
            req.params.organizationId as string,
            req.user!.userId,
            result.data
        );

        res.status(201).json({
            success: true,
            message: "Assessment created successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Get all assessments
export const getAll = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = assessmentFiltersSchema.safeParse(
            req.query
        );

        if (!result.success) {
            res.status(400).json({
                success: false,
                message: "Invalid query parameters",
                errors: result.error.issues
            });
            return;
        }

        const data = await getAssessments(
            req.params.organizationId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            ...data
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Get assessment details
export const getById = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const assessment = await getAssessmentById(
            req.params.organizationId as string,
            req.params.assessmentId as string
        );

        res.status(200).json({
            success: true,
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Update assessment
export const update = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = updateAssessmentSchema.safeParse(
            req.body
        );

        if (!result.success) {
            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });
            return;
        }

        const assessment = await updateAssessment(
            req.params.organizationId as string,
            req.params.assessmentId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Assessment updated successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Archive assessment
export const archive = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const assessment = await archiveAssessment(
            req.params.organizationId as string,
            req.params.assessmentId as string
        );

        res.status(200).json({
            success: true,
            message: "Assessment archived successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};