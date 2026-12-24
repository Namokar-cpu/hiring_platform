import mongoose, { Schema } from "mongoose";
import { codingLanguages } from "../questions/question.types";

const result = new Schema({
    questionId: { type: String, required: true },
    passedTests: { type: Number, min: 0 },
    totalTests: { type: Number, min: 1 },
    outcome: { type: String, required: true, enum: ["correct", "incorrect", "unanswered", "pending"] },
    earnedMarks: { type: Number, min: 0, default: null }
}, { _id: false });

const grade = new Schema({
    status: { type: String, required: true, enum: ["pending", "graded"] },
    earnedMarks: { type: Number, required: true, min: 0 },
    totalMarks: { type: Number, required: true, min: 1 },
    pendingMarks: { type: Number, required: true, min: 0 },
    percentage: { type: Number, min: 0, max: 100, default: null },
    results: [result]
}, { _id: false });

const schema = new Schema({
    invitationId: { type: Schema.Types.ObjectId, required: true, unique: true },
    organizationId: { type: Schema.Types.ObjectId, required: true },
    candidateId: { type: Schema.Types.ObjectId, required: true },
    publicationId: { type: Schema.Types.ObjectId, required: true },
    startedAt: { type: Date, required: true },
    deadline: { type: Date, required: true },
    submittedAt: Date,
    grade: { type: grade },
    status: { type: String, enum: ["active", "submitted", "timed-out"], default: "active" },
    answers: { type: Map, of: Schema.Types.Mixed, default: () => new Map() },
    languages: { type: Map, of: { type: String, enum: codingLanguages }, default: () => new Map() }
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ "grade.status": 1, _id: 1 });
schema.index({ status: 1, deadline: 1, _id: 1 });
schema.index({ organizationId: 1, submittedAt: -1, _id: -1 });

export const Attempt = mongoose.model("Attempt", schema);
