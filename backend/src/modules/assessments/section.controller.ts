import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    addSection,
    updateSection,
    removeSection,
    assignQuestions,
    removeQuestion,
    reorderQuestions
} from "./section.service";

import { AssessmentError } from "./assessment.service";

import {
    createSectionSchema,
    updateSectionSchema,
    assignQuestionsSchema,
    reorderQuestionsSchema
} from "./section.validation";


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


// Create section
export const create = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result =
            createSectionSchema.safeParse(req.body);

        if (!result.success) {

            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });

            return;
        }

        const assessment = await addSection(
            req.params.organizationId as string,
            req.params.assessmentId as string,
            result.data
        );

        res.status(201).json({
            success: true,
            message: "Section added successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Update section
export const update = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result =
            updateSectionSchema.safeParse(req.body);

        if (!result.success) {

            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });

            return;
        }

        const assessment = await updateSection(
            req.params.organizationId as string,
            req.params.assessmentId as string,
            req.params.sectionId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Section updated successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Remove section
export const remove = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const assessment = await removeSection(
            req.params.organizationId as string,
            req.params.assessmentId as string,
            req.params.sectionId as string
        );

        res.status(200).json({
            success: true,
            message: "Section removed successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Assign questions
export const assign = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result =
            assignQuestionsSchema.safeParse(req.body);

        if (!result.success) {

            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });

            return;
        }

        const assessment = await assignQuestions(
            req.params.organizationId as string,
            req.params.assessmentId as string,
            req.params.sectionId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Questions assigned successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Remove question
export const unassign = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const assessment = await removeQuestion(
            req.params.organizationId as string,
            req.params.assessmentId as string,
            req.params.sectionId as string,
            req.params.questionId as string
        );

        res.status(200).json({
            success: true,
            message: "Question removed successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Reorder questions
export const reorder = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result =
            reorderQuestionsSchema.safeParse(req.body);

        if (!result.success) {

            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });

            return;
        }

        const assessment = await reorderQuestions(
            req.params.organizationId as string,
            req.params.assessmentId as string,
            req.params.sectionId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Questions reordered successfully",
            assessment
        });

    } catch (error) {
        handleError(error, res, next);
    }
};