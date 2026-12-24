import mongoose, { Schema } from "mongoose";

const reference = (ref: string) => ({
    type: Schema.Types.ObjectId, ref, required: true, immutable: true
} as const);

const schema = new Schema({
    organizationId: reference("Organization"),
    candidateId: reference("Candidate"),
    jobId: reference("Job"),
    assessmentId: reference("Assessment"),
    publicationId: reference("AssessmentPublication"),
    createdBy: reference("User"),
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    status: {
        type: String, required: true, default: "pending",
        enum: ["pending", "revoked", "expired", "accepted"]
    },
    acceptedAt: Date,
    revokedAt: Date,
    revokedBy: { type: Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true });

// Preserve history while allowing only one outstanding invitation per application.
schema.index({ organizationId: 1, candidateId: 1 }, {
    unique: true, partialFilterExpression: { status: "pending" }
});
schema.index({ organizationId: 1, createdAt: -1 });

export const Invitation = mongoose.model("Invitation", schema);
