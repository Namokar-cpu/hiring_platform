import mongoose, { Schema } from "mongoose";

const ref = (model: string) => ({
    type: Schema.Types.ObjectId, ref: model, required: true, immutable: true
} as const);

const schema = new Schema({
    organizationId: ref("Organization"),
    candidateId: ref("Candidate"),
    jobId: ref("Job"),
    interviewerId: ref("User"),
    createdBy: ref("User"),
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    status: { type: String, enum: ["scheduled", "cancelled", "completed"], default: "scheduled" },
    slots: { type: [Schema.Types.Date], required: true },
    roomKeyHash: { type: String, select: false },
    cancelledAt: Date,
    completedAt: Date
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ roomKeyHash: 1 }, { unique: true, sparse: true });
schema.index({ organizationId: 1, startsAt: 1 });
schema.index({ interviewerId: 1, status: 1, startsAt: 1 });
schema.index({ candidateId: 1, status: 1, startsAt: 1 });

// Each occupied 15-minute slot has a unique index entry for each participant.
for (const field of ["candidateId", "interviewerId"]) {
    schema.index({ [field]: 1, slots: 1 }, {
        unique: true, partialFilterExpression: { status: "scheduled" }
    });
}
export const Interview = mongoose.model("Interview", schema);
