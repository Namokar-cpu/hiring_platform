import mongoose, { Schema } from "mongoose";

const jobSchema = new Schema(
    {
        organizationId: {
            type: Schema.Types.ObjectId,
            ref: "Organization",
            required: true
        },

        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        title: {
            type: String,
            required: true,
            trim: true
        },

        description: {
            type: String,
            required: true
        },

        department: {
            type: String,
            default: ""
        },

        location: {
            type: String,
            default: ""
        },

        employmentType: {
            type: String,
            enum: [
                "full-time",
                "part-time",
                "internship",
                "contract"
            ],
            required: true
        },

        workMode: {
            type: String,
            enum: ["remote", "onsite", "hybrid"],
            required: true
        },

        requiredSkills: {
            type: [String],
            default: []
        },

        preferredSkills: {
            type: [String],
            default: []
        },

        experienceLevel: {
            type: String,
            enum: [
                "fresher",
                "junior",
                "mid-level",
                "senior",
                "lead"
            ],
            required: true
        },

        minExperience: {
            type: Number,
            min: 0,
            default: 0
        },

        openings: {
            type: Number,
            min: 1,
            default: 1
        },

        status: {
            type: String,
            enum: [
                "draft",
                "published",
                "closed",
                "archived"
            ],
            default: "draft"
        }
    },
    {
        timestamps: true
    }
);

jobSchema.index({
    organizationId: 1,
    status: 1
});

jobSchema.index({
    organizationId: 1,
    createdAt: -1
});

export const Job = mongoose.model("Job", jobSchema);