import { Schema } from "mongoose";
import { maxLength } from "./room.events";

const ref = (model: string) => ({
    type: Schema.Types.ObjectId, ref: model, required: true, immutable: true
} as const);

export const chatMessageSchema = new Schema({
    organizationId: ref("Organization"),
    interviewId: ref("Interview"),
    senderId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    role: { type: String, enum: ["interviewer", "candidate"], required: true },
    clientMessageId: { type: String, required: true, lowercase: true },
    text: { type: String, required: true, trim: true, maxlength: maxLength }
}, { timestamps: { createdAt: true, updatedAt: false } });

chatMessageSchema.index({
    organizationId: 1, interviewId: 1, senderId: 1, role: 1, clientMessageId: 1
}, { unique: true });
chatMessageSchema.index({ organizationId: 1, interviewId: 1, _id: -1 });
