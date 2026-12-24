import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    createTestCase,
    getTestCases,
    getTestCaseById,
    updateTestCase,
    deleteTestCase,
    TestCaseError
} from "./testcase.service";

import {
    createTestCaseSchema,
    updateTestCaseSchema,
    testcaseFiltersSchema
} from "./testcase.validation";


const handleError = (
    error: unknown,
    res: Response,
    next: NextFunction
): void => {

    if (error instanceof TestCaseError) {

        res.status(error.statusCode).json({
            success: false,
            message: error.message
        });

        return;
    }

    next(error);
};


// Create test case
export const create = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result =
            createTestCaseSchema.safeParse(req.body);

        if (!result.success) {

            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });

            return;
        }

        const testcase = await createTestCase(
            req.params.organizationId as string,
            req.params.questionId as string,
            req.user!.userId,
            result.data
        );

        res.status(201).json({
            success: true,
            message: "Test case created successfully",
            testcase
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Get all test cases
export const getAll = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result =
            testcaseFiltersSchema.safeParse(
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

        const data = await getTestCases(
            req.params.organizationId as string,
            req.params.questionId as string,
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


// Get individual test case
export const getById = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const testcase = await getTestCaseById(
            req.params.organizationId as string,
            req.params.questionId as string,
            req.params.testcaseId as string
        );

        res.status(200).json({
            success: true,
            testcase
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Update test case
export const update = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result =
            updateTestCaseSchema.safeParse(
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

        const testcase = await updateTestCase(
            req.params.organizationId as string,
            req.params.questionId as string,
            req.params.testcaseId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Test case updated successfully",
            testcase
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Delete test case
export const remove = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        await deleteTestCase(
            req.params.organizationId as string,
            req.params.questionId as string,
            req.params.testcaseId as string
        );

        res.status(200).json({
            success: true,
            message: "Test case deleted successfully"
        });

    } catch (error) {
        handleError(error, res, next);
    }
};