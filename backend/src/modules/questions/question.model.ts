import mongoose, { Schema } from "mongoose";
import { codingLanguages } from "./question.types";

const mcqSchema = new Schema(
    {
        options: {
            type: [String],
            required: true
        },

        correctOptionIndex: {
            type: Number,
            required: true,
            min: 0
        },

        explanation: {
            type: String,
            default: ""
        }
    },
    {
        _id: false
    }
);

const codingSchema = new Schema(
    {
        inputFormat: {
            type: String,
            required: true
        },

        outputFormat: {
            type: String,
            required: true
        },

        constraints: {
            type: [String],
            default: []
        },

        language: {
            type: String,
            enum: codingLanguages,
            required: true
        },

        allowedLanguages: {
            type: [String],
            enum: codingLanguages,
            default: undefined
        },

        starterCode: {
            type: String,
            default: ""
        }
    },
    {
        _id: false
    }
);

const questionSchema = new Schema(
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

        statement: {
            type: String,
            required: true
        },

        type: {
            type: String,
            enum: ["mcq", "coding"],
            required: true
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

        marks: {
            type: Number,
            required: true,
            min: 1,
            max: 100
        },

        mcq: {
            type: mcqSchema,
            default: undefined
        },

        coding: {
            type: codingSchema,
            default: undefined
        },

        source: {
            type: String,
            enum: ["manual", "ai-generated"],
            default: "manual"
        },

        status: {
            type: String,
            enum: ["active", "archived"],
            default: "active"
        }
    },
    {
        timestamps: true
    }
);

questionSchema.index({
    organizationId: 1,
    type: 1,
    difficulty: 1
});

questionSchema.index({
    organizationId: 1,
    status: 1,
    createdAt: -1
});

questionSchema.index({
    organizationId: 1,
    skills: 1
});

export const Question = mongoose.model(
    "Question",
    questionSchema
);
