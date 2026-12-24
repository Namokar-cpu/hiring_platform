import mongoose, { Schema } from "mongoose";

const membershipSchema = new Schema(
    {
        userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        organizationId: {
            type: Schema.Types.ObjectId,
            ref: "Organization",
            required: true
        },

        role: {
            type: String,
            enum: ["owner", "recruiter", "interviewer"],
            required: true
        },

        isActive: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true
    }
);

membershipSchema.index(
    { userId: 1, organizationId: 1 },
    { unique: true }
);

export const Membership = mongoose.model(
    "Membership",
    membershipSchema
);