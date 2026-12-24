import mongoose, { Schema } from "mongoose";
import { AssessmentSnapshotData } from "./publication.types";

interface AssessmentPublicationDocument {
    organizationId: mongoose.Types.ObjectId;
    assessmentId: mongoose.Types.ObjectId;
    jobId: mongoose.Types.ObjectId;
    publishedBy: mongoose.Types.ObjectId;
    version: number;
    publishedAt: Date;
    snapshot: AssessmentSnapshotData;
}

const publicationSchema =
    new Schema<AssessmentPublicationDocument>(
        {
            organizationId: {
                type: Schema.Types.ObjectId,
                ref: "Organization",
                required: true,
                immutable: true
            },

            assessmentId: {
                type: Schema.Types.ObjectId,
                ref: "Assessment",
                required: true,
                immutable: true
            },

            jobId: {
                type: Schema.Types.ObjectId,
                ref: "Job",
                required: true,
                immutable: true
            },

            publishedBy: {
                type: Schema.Types.ObjectId,
                ref: "User",
                required: true,
                immutable: true
            },

            version: {
                type: Number,
                required: true,
                min: 1,
                immutable: true
            },

            publishedAt: {
                type: Date,
                required: true,
                immutable: true
            },

            snapshot: {
                type: Schema.Types.Mixed,
                required: true,
                immutable: true
            }
        },
        {
            timestamps: true
        }
    );

publicationSchema.index(
    {
        organizationId: 1,
        assessmentId: 1,
        version: 1
    },
    {
        unique: true
    }
);

publicationSchema.index({
    organizationId: 1,
    publishedAt: -1
});

export const AssessmentPublication = mongoose.model(
    "AssessmentPublication",
    publicationSchema
);