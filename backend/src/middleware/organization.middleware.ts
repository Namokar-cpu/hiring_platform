import {
    Request,
    Response,
    NextFunction
} from "express";

import mongoose from "mongoose";

import { Membership } from
    "../modules/organizations/membership.model";

import { Organization } from
    "../modules/organizations/organization.model";

import { OrganizationRole } from
    "../modules/organizations/organization.types";

export const authorizeOrganization = (
    ...allowedRoles: OrganizationRole[]
) => {

    return async (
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
                req.params.organizationId;

            if (
                typeof organizationId !== "string" ||
                !mongoose.isValidObjectId(organizationId)
            ) {
                res.status(400).json({
                    success: false,
                    message: "Invalid organization ID"
                });
                return;
            }

            const membership = await Membership.findOne({
                userId: req.user.userId,
                organizationId,
                isActive: true
            });

            if (!membership) {
                res.status(403).json({
                    success: false,
                    message: "Organization access denied"
                });
                return;
            }

            const organization = await Organization.exists({
                _id: organizationId,
                isActive: true
            });

            if (!organization) {
                res.status(404).json({
                    success: false,
                    message: "Organization not found"
                });
                return;
            }

            if (
                allowedRoles.length > 0 &&
                !allowedRoles.includes(membership.role)
            ) {
                res.status(403).json({
                    success: false,
                    message: "Insufficient permissions"
                });
                return;
            }

            next();

        } catch (error) {
            next(error);
        }
    };
};