import {
    Request,
    Response,
    NextFunction
} from "express";

import {
    addMember,
    getMembers,
    updateMember,
    removeMember
} from "./membership.service";

import {
    addMemberSchema,
    updateMemberSchema
} from "./membership.validation";

import { OrganizationError } from "./organization.service";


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


export const add = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = addMemberSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });
            return;
        }

        const membership = await addMember(
            req.params.organizationId as string,
            result.data
        );

        res.status(201).json({
            success: true,
            message: "Member added successfully",
            membership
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

        const members = await getMembers(
            req.params.organizationId as string
        );

        res.status(200).json({
            success: true,
            count: members.length,
            members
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

        const result = updateMemberSchema.safeParse(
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

        const membership = await updateMember(
            req.params.organizationId as string,
            req.params.membershipId as string,
            result.data
        );

        res.status(200).json({
            success: true,
            message: "Member role updated",
            membership
        });

    } catch (error) {
        handleError(error, res, next);
    }
};


export const remove = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    try {

        const result = await removeMember(
            req.params.organizationId as string,
            req.params.membershipId as string
        );

        res.status(200).json({
            success: true,
            ...result
        });

    } catch (error) {
        handleError(error, res, next);
    }
};