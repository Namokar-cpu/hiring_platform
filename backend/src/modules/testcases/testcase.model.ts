import mongoose, { Schema } from "mongoose";

const testcaseSchema = new Schema(
    {
        organizationId: {
            type: Schema.Types.ObjectId,
            ref: "Organization",
            required: true
        },

        questionId: {
            type: Schema.Types.ObjectId,
            ref: "Question",
            required: true
        },

        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        input: {
            type: String,
            required: true
        },

        expectedOutput: {
            type: String,
            required: true
        },

        visibility: {
            type: String,
            enum: ["public", "hidden"],
            default: "hidden"
        },

        order: {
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
        timestamps: true
    }
);

testcaseSchema.index(
    {
        organizationId: 1,
        questionId: 1,
        order: 1
    },
    {
        unique: true
    }
);

testcaseSchema.index({
    organizationId: 1,
    questionId: 1,
    visibility: 1
});

export const TestCase = mongoose.model(
    "TestCase",
    testcaseSchema
);