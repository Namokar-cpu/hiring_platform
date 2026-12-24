import mongoose from "mongoose";

import { Organization } from "./organization.model";
import { Membership } from "./membership.model";

import {
    CreateOrganizationInput,
    UpdateOrganizationInput
} from "./organization.types";

export class OrganizationError extends Error {
    constructor(
        message: string,
        public statusCode: number
    ) {
        super(message);
    }
}

export const createOrganization = async (
    userId: string,
    data: CreateOrganizationInput
) => {

    const session = await mongoose.startSession();

    try {

        return await session.withTransaction(async () => {

            const organization = new Organization({
                ...data,
                createdBy: userId
            });

            await organization.save({ session });

            const membership = new Membership({
                userId,
                organizationId: organization._id,
                role: "owner"
            });

            await membership.save({ session });

            return {
                organization,
                membership
            };
        });

    } finally {
        await session.endSession();
    }
};

export const getMyOrganizations = async (
    userId: string
) => {

    const memberships = await Membership.find({
        userId,
        isActive: true
    }).populate({
        path: "organizationId",
        match: { isActive: true }
    });

    return memberships
        .filter((membership) => membership.organizationId)
        .map((membership) => ({
            organization: membership.organizationId,
            role: membership.role
        }));
};

export const getOrganizationById = async (
    organizationId: string
) => {

    const organization = await Organization.findOne({
        _id: organizationId,
        isActive: true
    });

    if (!organization) {
        throw new OrganizationError(
            "Organization not found",
            404
        );
    }

    return organization;
};

export const updateOrganization = async (
    organizationId: string,
    data: UpdateOrganizationInput
) => {

    const organization =
        await Organization.findOneAndUpdate(
            {
                _id: organizationId,
                isActive: true
            },
            {
                $set: data
            },
            {
                new: true,
                runValidators: true
            }
        );

    if (!organization) {
        throw new OrganizationError(
            "Organization not found",
            404
        );
    }

    return organization;
};