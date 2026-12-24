import mongoose, { Schema } from "mongoose";

import {
    CANDIDATE_STATUSES
} from "./candidate.types";


const candidateSchema = new Schema(
    {
        organizationId: {
            type: Schema.Types.ObjectId,
            ref: "Organization",
            required: true,
            immutable: true
        },

        jobId: {
            type: Schema.Types.ObjectId,
            ref: "Job",
            required: true,
            immutable: true
        },

        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true
        },

        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100
        },

        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
            maxlength: 254
        },

        phone: {
            type: String,
            default: ""
        },

        location: {
            type: String,
            default: ""
        },

        experienceYears: {
            type: Number,
            min: 0,
            max: 60,
            default: 0
        },

        currentCompany: {
            type: String,
            default: ""
        },

        skills: {
            type: [String],
            default: []
        },

        resumeUrl: {
            type: String,
            default: ""
        },

        linkedinUrl: {
            type: String,
            default: ""
        },

        githubUrl: {
            type: String,
            default: ""
        },

        status: {
            type: String,
            enum: CANDIDATE_STATUSES,
            default: "applied",
            required: true
        },

        statusUpdatedAt: {
            type: Date,
            default: Date.now
        },

        isActive: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true,
        optimisticConcurrency: true
    }
);


// Prevent duplicate applications for the same job

candidateSchema.index(
    {
        organizationId: 1,
        jobId: 1,
        email: 1
    },
    {
        unique: true
    }
);


// Organization and status filtering

candidateSchema.index({
    organizationId: 1,
    status: 1,
    createdAt: -1
});


// Job-based filtering

candidateSchema.index({
    organizationId: 1,
    jobId: 1,
    createdAt: -1
});


export const Candidate = mongoose.model(
    "Candidate",
    candidateSchema
);