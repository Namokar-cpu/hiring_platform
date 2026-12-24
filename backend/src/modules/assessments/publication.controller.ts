import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    previewAssessment,
    publishAssessment
} from "./publication.service";

import { AssessmentError } from "./assessment.service";


// Preview controller

export const preview = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const organizationId =
            req.params.organizationId as string;

        const assessmentId =
            req.params.assessmentId as string;

        const result = await previewAssessment(
            organizationId,
            assessmentId
        );

        res.status(200).json({
            success: true,
            ...result
        });

    } catch (error) {

        if (error instanceof AssessmentError) {

            res.status(error.statusCode).json({
                success: false,
                message: error.message
            });

            return;
        }

        next(error);
    }
};


// Publish controller

export const publish = async (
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

        const organizationId =
            req.params.organizationId as string;

        const assessmentId =
            req.params.assessmentId as string;

        const result = await publishAssessment(
            organizationId,
            assessmentId,
            req.user.userId
        );

        res.status(200).json({
            success: true,
            message: "Assessment published successfully",
            ...result
        });

    } catch (error) {

        if (error instanceof AssessmentError) {

            res.status(error.statusCode).json({
                success: false,
                message: error.message
            });

            return;
        }

        next(error);
    }
};