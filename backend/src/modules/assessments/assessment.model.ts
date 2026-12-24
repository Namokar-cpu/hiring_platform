import mongoose, { Schema } from "mongoose";

const sectionSchema = new Schema({

    title: {
        type: String,
        required: true,
        trim: true
    },

    type: {
        type: String,
        enum: ["mcq", "coding"],
        required: true
    },

    questionIds: [{
        type: Schema.Types.ObjectId,
        ref: "Question"
    }],

    order: {
        type: Number,
        required: true,
        min: 0
    }

});

const assessmentSchema = new Schema(
    {
        organizationId: {
            type: Schema.Types.ObjectId,
            ref: "Organization",
            required: true
        },

        jobId: {
            type: Schema.Types.ObjectId,
            ref: "Job",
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
            default: ""
        },

        instructions: {
            type: String,
            default: ""
        },

        durationMinutes: {
            type: Number,
            required: true,
            min: 5,
            max: 300
        },

        difficulty: {
            type: String,
            enum: [
                "beginner",
                "intermediate",
                "advanced"
            ],
            required: true
        },

        skills: {
            type: [String],
            default: []
        },

        sections: {
            type: [sectionSchema],
            default: []
        },

        totalMarks: {
            type: Number,
            min: 0,
            default: 0
        },

        status: {
            type: String,
            enum: [
                "draft",
                "published",
                "archived"
            ],
            default: "draft"
        },

        source: {
            type: String,
            enum: ["manual", "question-bank", "ai-generated"],
            default: "manual"
        },

        version: {
            type: Number,
            min: 1,
            default: 1
        },

        publishedAt: {
            type: Date,
            default: null
        }
    },
    {
    timestamps: true,
    optimisticConcurrency: true
}
);

assessmentSchema.index({
    organizationId: 1,
    jobId: 1
});

assessmentSchema.index({
    organizationId: 1,
    status: 1,
    createdAt: -1
});

export const Assessment = mongoose.model(
    "Assessment",
    assessmentSchema
);