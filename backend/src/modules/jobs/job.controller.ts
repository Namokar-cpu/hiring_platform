import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    createJob,
    getJobs,
    getJobById,
    updateJob,
    updateJobStatus,
    JobError
} from "./job.service";

import {
    createJobSchema,
    updateJobSchema,
    updateJobStatusSchema,
    jobFiltersSchema
} from "./job.validation";


const handleError = (
    error: unknown,
    res: Response,
    next: NextFunction
): void => {

    if (error instanceof JobError) {
        res.status(error.statusCode).json({
            success: false,
            message: error.message
        });
        return;
    }

    next(error);
};


// Create job
export const create = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = createJobSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });
            return;
        }

        const job = await createJob(
            req.params.organizationId as string,
            req.user!.userId,
            result.data
        );

        res.status(201).json({
            success: true,
            message: "Job created successfully",
            job
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Get all jobs
export const getAll = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = jobFiltersSchema.safeParse(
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

        const data = await getJobs(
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


// Get individual job
export const getById = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const job = await getJobById(
            req.params.organizationId as string,
            req.params.jobId as string
        );

        res.status(200).json({
            success: true,
            job
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Update job
export const update = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = updateJobSchema.safeParse(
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

        const job = await updateJob(
            req.params.organizationId as string,
            req.params.jobId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Job updated successfully",
            job
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


// Update job status
export const changeStatus = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = updateJobStatusSchema.safeParse(
            req.body
        );

        if (!result.success) {
            res.status(400).json({
                success: false,
                message: "Invalid job status",
                errors: result.error.issues
            });
            return;
        }

        const job = await updateJobStatus(
            req.params.organizationId as string,
            req.params.jobId as string,
            result.data.status
        );

        res.status(200).json({
            success: true,
            message: "Job status updated successfully",
            job
        });

    } catch (error) {
        handleError(error, res, next);
    }
};