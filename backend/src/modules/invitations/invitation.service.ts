import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { Assessment } from "../assessments/assessment.model";
import { AssessmentPublication } from "../assessments/publication.model";
import { Candidate } from "../candidates/candidate.model";
import { Job } from "../jobs/job.model";
import { Organization } from "../organizations/organization.model";
import { Invitation } from "./invitation.model";
import type { CreateInput, Filters } from "./invitation.validation";

export class InvitationError extends Error {
    constructor(public statusCode: number, message: string) {
        super(message);
    }
}

export const digest = (token: string) => createHash("sha256").update(token).digest("hex");

function present(row: InstanceType<typeof Invitation>) {
    // Newly created documents include select:false fields. Always whitelist the response.
    const { _id, organizationId, candidateId, assessmentId, jobId, publicationId,
        createdBy, createdAt, expiresAt, revokedAt, revokedBy, status } = row;
    return { _id, organizationId, candidateId, assessmentId, jobId, publicationId,
        createdBy, createdAt, expiresAt, revokedAt, revokedBy,
        status: status === "pending" && expiresAt.getTime() <= Date.now() ? "expired" : status };
}

export async function issue(organizationId: string, createdBy: string,
    input: CreateInput | { invitationId: string; expiresInHours: number }) {
    return mongoose.connection.transaction(async session => {
        const previous = "invitationId" in input
            ? await Invitation.findOne({ _id: input.invitationId, organizationId }).session(session)
            : null;
        if ("invitationId" in input && !previous) throw new InvitationError(404, "Invitation not found");
        if (previous && previous.status !== "pending") throw new InvitationError(409, "Invitation closed");
        const { candidateId, assessmentId } = "candidateId" in input ? input : previous!;
        const { expiresInHours } = input;
        const scope = { organizationId, candidateId };
        const candidate = await Candidate.findOne({
            _id: candidateId, organizationId, isActive: true
        }).session(session);
        if (!candidate) throw new InvitationError(404, "Candidate not found");
        if (!["applied", "invited"].includes(candidate.status)) {
            throw new InvitationError(409, "Candidate cannot be invited at this stage");
        }

        const jobId = candidate.jobId;
        const job = await Job.exists({
            _id: jobId, organizationId, status: { $in: ["draft", "published"] }
        }).session(session);
        if (!job) throw new InvitationError(409, "Job unavailable");

        const assessment = await Assessment.findOne({
            _id: assessmentId, organizationId, jobId, status: "published"
        }).session(session);
        if (!assessment) throw new InvitationError(404, "Published assessment not found for this job");
        const publication = await AssessmentPublication.exists({
            organizationId, assessmentId, jobId, version: assessment.version
        }).session(session);
        if (!publication) throw new InvitationError(409, "Assessment publication missing");

        const now = new Date();
        const pending = await Invitation.findOne({ ...scope, status: "pending" }).session(session);
        if (previous) {
            if (!pending?._id.equals(previous._id) || !previous.publicationId.equals(publication._id)
                || candidate.status !== "invited") {
                throw new InvitationError(409, "Invitation cannot be reissued");
            }
            const token = randomBytes(32).toString("base64url");
            previous.tokenHash = digest(token);
            previous.expiresAt = new Date(now.getTime() + expiresInHours * 3600000);
            await previous.save({ session });
            return { invitation: present(previous), token };
        }
        if (pending) {
            if (pending.expiresAt > now) throw new InvitationError(409, "Candidate already invited");
            pending.status = "expired";
            await pending.save({ session });
        }

        candidate.status = "invited";
        candidate.statusUpdatedAt = now;
        await candidate.save({ session });
        const token = randomBytes(32).toString("base64url");
        const row = new Invitation({
            ...scope, jobId, assessmentId, publicationId: publication._id, createdBy,
            tokenHash: digest(token), expiresAt: new Date(now.getTime() + expiresInHours * 3600000)
        });
        await row.save({ session });
        return { invitation: present(row), token };
    });
}

export async function list(organizationId: string, filters: Filters) {
    const { page, limit, ...ids } = filters;
    const query = { organizationId, ...ids };
    const [rows, total] = await Promise.all([
        Invitation.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
        Invitation.countDocuments(query)
    ]);
    return { invitations: rows.map(present), pagination: { page, limit, total } };
}

export async function detail(organizationId: string, invitationId: string) {
    const row = await Invitation.findOne({ organizationId, _id: invitationId });
    if (!row) throw new InvitationError(404, "Invitation not found");
    return present(row);
}

export async function revoke(organizationId: string, invitationId: string, userId: string) {
    return mongoose.connection.transaction(async session => {
        const row = await Invitation.findOne({ organizationId, _id: invitationId }).session(session);
        if (!row) throw new InvitationError(404, "Invitation not found");
        if (row.status !== "pending") throw new InvitationError(409, "Invitation already closed");
        row.status = row.expiresAt.getTime() <= Date.now() ? "expired" : "revoked";
        row.revokedAt = new Date();
        row.revokedBy = new mongoose.Types.ObjectId(userId);
        await row.save({ session });
        await Candidate.updateOne({
            _id: row.candidateId, organizationId, isActive: true, status: "invited"
        }, {
            $set: { status: "applied", statusUpdatedAt: new Date() }, $inc: { __v: 1 }
        }, { session });
        return present(row);
    });
}

export async function verify(token: string) {
    const unavailable = new InvitationError(404, "Invitation invalid or unavailable");
    const row = await Invitation.findOne({
        tokenHash: digest(token), status: "pending", expiresAt: { $gt: new Date() }
    });
    if (!row) throw unavailable;
    const { organizationId, jobId, assessmentId, candidateId, publicationId } = row;
    const [org, job, candidate, assessment, publication] = await Promise.all([
        Organization.exists({ _id: organizationId, isActive: true }),
        Job.exists({ _id: jobId, organizationId, status: { $in: ["draft", "published"] } }),
        Candidate.exists({ _id: candidateId, organizationId, jobId, isActive: true, status: "invited" }),
        Assessment.exists({ _id: assessmentId, organizationId, jobId, status: "published" }),
        AssessmentPublication.findOne({ _id: publicationId, organizationId, jobId, assessmentId })
            .select("snapshot.title snapshot.durationMinutes snapshot.totalQuestions")
    ]);
    if (!org || !job || !candidate || !assessment || !publication) throw unavailable;
    const { title, durationMinutes, totalQuestions } = publication.snapshot;
    return { title, durationMinutes, totalQuestions, expiresAt: row.expiresAt };
}
