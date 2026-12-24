import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    createQuestion,
    getQuestions,
    getQuestionById,
    updateQuestion,
    archiveQuestion,
    QuestionError
} from "./question.service";

import {
    createQuestionSchema,
    updateQuestionSchema,
    questionFiltersSchema
} from "./question.validation";


const handleError = (
    error: unknown,
    res: Response,
    next: NextFunction
): void => {

    if (error instanceof QuestionError) {
        res.status(error.statusCode).json({
            success: false,
            message: error.message
        });
        return;
    }

    next(error);
};


// Create question
export const create = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = createQuestionSchema.safeParse(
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

        const question = await createQuestion(
            req.params.organizationId as string,
            req.user!.userId,
            result.data
        );

        res.status(201).json({
            success: true,
            message: "Question created successfully",
            question
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Get all questions
export const getAll = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = questionFiltersSchema.safeParse(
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

        const data = await getQuestions(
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


// Get individual question
export const getById = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const question = await getQuestionById(
            req.params.organizationId as string,
            req.params.questionId as string
        );

        res.status(200).json({
            success: true,
            question
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Update question
export const update = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = updateQuestionSchema.safeParse(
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

        const question = await updateQuestion(
            req.params.organizationId as string,
            req.params.questionId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Question updated successfully",
            question
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Archive question
export const archive = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const question = await archiveQuestion(
            req.params.organizationId as string,
            req.params.questionId as string
        );

        res.status(200).json({
            success: true,
            message: "Question archived successfully",
            question
        });

    } catch (error) {
        handleError(error, res, next);
    }
};