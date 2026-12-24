import mongoose from "mongoose";

import { User } from "../users/user.model";
import { Membership } from "./membership.model";
import { OrganizationError } from "./organization.service";

import {
    AddMemberInput,
    UpdateMemberInput
} from "./membership.types";


// Add a new member
export const addMember = async (
    organizationId: string,
    data: AddMemberInput
) => {

    const user = await User.findOne({
        email: data.email,
        isActive: true
    });

    if (!user) {
        throw new OrganizationError(
            "Registered user not found",
            404
        );
    }

    const existingMember = await Membership.findOne({
        userId: user._id,
        organizationId
    });

    if (existingMember) {

        if (existingMember.role === "owner") {
            throw new OrganizationError(
                "Owner membership cannot be modified",
                403
            );
        }

        if (existingMember.isActive) {
            throw new OrganizationError(
                "User is already a member",
                409
            );
        }

        // Reactivate a previously removed member
        const reactivated = await Membership.findOneAndUpdate(
            {
                _id: existingMember._id,
                organizationId,
                role: { $ne: "owner" },
                isActive: false
            },
            {
                $set: {
                    role: data.role,
                    isActive: true
                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!reactivated) {
            throw new OrganizationError(
                "Membership state changed",
                409
            );
        }

        return reactivated;
    }

    try {

        return await Membership.create({
            userId: user._id,
            organizationId,
            role: data.role,
            isActive: true
        });

    } catch (error) {

        if ((error as { code?: number }).code === 11000) {
            throw new OrganizationError(
                "User is already a member",
                409
            );
        }

        throw error;
    }
};


// Retrieve organization members
export const getMembers = async (
    organizationId: string
) => {

    return await Membership.find({
        organizationId,
        isActive: true
    }).populate(
        "userId",
        "name email isActive"
    );
};


// Update member role
export const updateMember = async (
    organizationId: string,
    membershipId: string,
    data: UpdateMemberInput
) => {

    if (!mongoose.isValidObjectId(membershipId)) {
        throw new OrganizationError(
            "Invalid membership ID",
            400
        );
    }

    const membership = await Membership.findOne({
        _id: membershipId,
        organizationId,
        isActive: true
    });

    if (!membership) {
        throw new OrganizationError(
            "Membership not found",
            404
        );
    }

    if (membership.role === "owner") {
        throw new OrganizationError(
            "Owner role cannot be modified",
            403
        );
    }

    const updated = await Membership.findOneAndUpdate(
        {
            _id: membershipId,
            organizationId,
            isActive: true,
            role: { $ne: "owner" }
        },
        {
            $set: { role: data.role }
        },
        {
            new: true,
            runValidators: true
        }
    );

    if (!updated) {
        throw new OrganizationError(
            "Membership state changed",
            409
        );
    }

    return updated;
};


// Remove a member
export const removeMember = async (
    organizationId: string,
    membershipId: string
) => {

    if (!mongoose.isValidObjectId(membershipId)) {
        throw new OrganizationError(
            "Invalid membership ID",
            400
        );
    }

    const membership = await Membership.findOne({
        _id: membershipId,
        organizationId,
        isActive: true
    });

    if (!membership) {
        throw new OrganizationError(
            "Membership not found",
            404
        );
    }

    if (membership.role === "owner") {
        throw new OrganizationError(
            "Organization owner cannot be removed",
            403
        );
    }

    const result = await Membership.updateOne(
        {
            _id: membershipId,
            organizationId,
            isActive: true,
            role: { $ne: "owner" }
        },
        {
            $set: { isActive: false }
        }
    );

    if (result.modifiedCount !== 1) {
        throw new OrganizationError(
            "Membership state changed",
            409
        );
    }

    return {
        message: "Member removed successfully"
    };
};