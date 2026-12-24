import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    createCandidate,
    getCandidates,
    getCandidateById,
    updateCandidate,
    updateCandidateStatus,
    archiveCandidate,
    CandidateError
} from "./candidate.service";

import {
    createCandidateSchema,
    updateCandidateSchema,
    updateCandidateStatusSchema,
    candidateFiltersSchema
} from "./candidate.validation";


// Common error handler

const handleError = (
    error: unknown,
    res: Response,
    next: NextFunction
): void => {

    if (error instanceof CandidateError) {

        res.status(error.statusCode).json({

            success: false,

            message: error.message

        });

        return;
    }

    next(error);
};


// Create candidate

export const create = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        if (!req.user) {

            res.status(401).json({

                success: false,

                message: "Authentication required"

            });

            return;
        }

        const validation =
            createCandidateSchema.safeParse(
                req.body
            );

        if (!validation.success) {

            res.status(400).json({

                success: false,

                message: "Validation failed",

                errors: validation.error.issues

            });

            return;
        }

        const candidate =
            await createCandidate(

                req.params.organizationId as string,

                req.user.userId,

                validation.data

            );

        res.status(201).json({

            success: true,

            message: "Candidate created successfully",

            candidate

        });

    } catch (error) {

        handleError(error, res, next);
    }
};


// Get all candidates

export const getAll = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const validation =
            candidateFiltersSchema.safeParse(
                req.query
            );

        if (!validation.success) {

            res.status(400).json({

                success: false,

                message: "Invalid query parameters",

                errors: validation.error.issues

            });

            return;
        }

        const result = await getCandidates(

            req.params.organizationId as string,

            validation.data

        );

        res.status(200).json({

            success: true,

            ...result

        });

    } catch (error) {

        handleError(error, res, next);
    }
};


// Get candidate by ID

export const getById = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const candidate =
            await getCandidateById(

                req.params.organizationId as string,

                req.params.candidateId as string

            );

        res.status(200).json({

            success: true,

            candidate

        });

    } catch (error) {

        handleError(error, res, next);
    }
};


// Update candidate profile

export const update = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const validation =
            updateCandidateSchema.safeParse(
                req.body
            );

        if (!validation.success) {

            res.status(400).json({

                success: false,

                message: "Validation failed",

                errors: validation.error.issues

            });

            return;
        }

        const candidate =
            await updateCandidate(

                req.params.organizationId as string,

                req.params.candidateId as string,

                validation.data

            );

        res.status(200).json({

            success: true,

            message: "Candidate updated successfully",

            candidate

        });

    } catch (error) {

        handleError(error, res, next);
    }
};


// Update application status

export const updateStatus = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const validation =
            updateCandidateStatusSchema.safeParse(
                req.body
            );

        if (!validation.success) {

            res.status(400).json({

                success: false,

                message: "Invalid candidate status",

                errors: validation.error.issues

            });

            return;
        }

        const candidate =
            await updateCandidateStatus(

                req.params.organizationId as string,

                req.params.candidateId as string,

                validation.data.status

            );

        res.status(200).json({

            success: true,

            message: "Candidate status updated successfully",

            candidate

        });

    } catch (error) {

        handleError(error, res, next);
    }
};


// Archive candidate

export const archive = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const candidate =
            await archiveCandidate(

                req.params.organizationId as string,

                req.params.candidateId as string

            );

        res.status(200).json({

            success: true,

            message: "Candidate archived successfully",

            candidate

        });

    } catch (error) {

        handleError(error, res, next);
    }
};