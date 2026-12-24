import { Request, Response, NextFunction } from "express";

import {
    createOrganization,
    getMyOrganizations,
    getOrganizationById,
    updateOrganization,
    OrganizationError
} from "./organization.service";

import {
    createOrganizationSchema,
    updateOrganizationSchema
} from "./organization.validation";

const handleError = (
    error: unknown,
    res: Response,
    next: NextFunction
): void => {

    if (error instanceof OrganizationError) {
        res.status(error.statusCode).json({
            success: false,
            message: error.message
        });
        return;
    }

    next(error);
};

export const create = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {
        const result = createOrganizationSchema.safeParse(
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

        const data = await createOrganization(
            req.user!.userId,
            result.data
        );

        res.status(201).json({
            success: true,
            message: "Organization created successfully",
            data
        });

    } catch (error) {
        handleError(error, res, next);
    }
};

export const getAll = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {
        const organizations = await getMyOrganizations(
            req.user!.userId
        );

        res.status(200).json({
            success: true,
            count: organizations.length,
            organizations
        });

    } catch (error) {
        handleError(error, res, next);
    }
};

export const getById = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {
        const organization = await getOrganizationById(
            req.params.organizationId as string
        );

        res.status(200).json({
            success: true,
            organization
        });

    } catch (error) {
        handleError(error, res, next);
    }
};

export const update = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {
        const result = updateOrganizationSchema.safeParse(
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

        const organization = await updateOrganization(
            req.params.organizationId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Organization updated successfully",
            organization
        });

    } catch (error) {
        handleError(error, res, next);
    }
};