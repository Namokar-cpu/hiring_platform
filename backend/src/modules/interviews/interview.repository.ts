import { Interview } from "./interview.model";
import type { InterviewRow, InterviewStore } from "./interview.store";
import { Candidate } from "../candidates/candidate.model";
import { Membership } from "../organizations/membership.model";
import { Organization } from "../organizations/organization.model";
import { Job } from "../jobs/job.model";
import { User } from "../users/user.model";

export const activeRole: InterviewStore["activeRole"] =
    async (org, user) => {

        const organization = await Organization.findOne({
            _id: org,
            isActive: true
        });

        if (!organization) {
            return null;
        }

        const membership = await Membership.findOne({
            organizationId: org,
            userId: user,
            isActive: true
        });

        if (!membership) {
            return null;
        }

        return membership.role;
    };

export const participants: InterviewStore["participants"] =
    async (org, candidate, interviewer) => {

        const candidateData = await Candidate.findOne({
            _id: candidate,
            organizationId: org
        });

        if (!candidateData) {
            return null;
        }

        const jobData = await Job.findOne({
            _id: candidateData.jobId,
            organizationId: org
        });

        if (!jobData) {
            return null;
        }

        const interviewerData = await User.findOne({
            _id: interviewer,
            isActive: true
        });

        if (!interviewerData) {
            return null;
        }

        const interviewerMembership = await Membership.findOne({
            organizationId: org,
            userId: interviewer,
            isActive: true,
            role: "interviewer"
        });

        if (!interviewerMembership) {
            return null;
        }

        const organization = await Organization.findOne({ _id: org, isActive: true });
        if (!organization) {
            return null;
        }

        return {
            orgActive: organization.isActive,
            candidateActive: candidateData.isActive,
            candidateStatus: candidateData.status,
            jobId: jobData._id.toString(),
            jobStatus: jobData.status,
            interviewerActive: interviewerData.isActive,
            interviewerRole: interviewerMembership.role
        };
    };

function toRow(doc: InstanceType<typeof Interview>): InterviewRow {
    return {
        _id: doc._id.toString(),
        organizationId: doc.organizationId.toString(),
        candidateId: doc.candidateId.toString(),
        jobId: doc.jobId.toString(),
        interviewerId: doc.interviewerId.toString(),
        createdBy: doc.createdBy.toString(),
        startsAt: doc.startsAt,
        endsAt: doc.endsAt,
        slots: Array.from(doc.slots),
        status: doc.status,
        revision: doc.__v
    };
}

export const interviewRepository: InterviewStore = {
    activeRole,
    participants,

    async insert(data) {
        return toRow(await Interview.create(data));
    },

    async list(scope, skip, limit) {
        const docs = await Interview.find(scope)
            .sort({ startsAt: 1, _id: 1 })
            .skip(skip)
            .limit(limit);
        return docs.map(toRow);
    },

    async get(scope, id) {
        const doc = await Interview.findOne({ ...scope, _id: id });
        return doc ? toRow(doc) : null;
    },

    async byHash(hash) {
        const doc = await Interview.findOne({ roomKeyHash: hash, status: "scheduled" });
        return doc ? toRow(doc) : null;
    },

    async change(org, id, revision, changes) {
        const update = changes.roomKeyHash === null
            ? {
                $set: changes.status === "cancelled"
                    ? { status: changes.status, cancelledAt: changes.cancelledAt }
                    : { status: changes.status, completedAt: changes.completedAt },
                $unset: { roomKeyHash: 1 }
            }
            : { $set: { ...changes.timing, roomKeyHash: changes.roomKeyHash } };

        const doc = await Interview.findOneAndUpdate(
            { organizationId: org, _id: id, status: "scheduled", __v: revision },
            { ...update, $inc: { __v: 1 } },
            { returnDocument: "after", runValidators: true }
        );
        return doc ? toRow(doc) : null;
    }
};
