import mongoose from "mongoose";

import { Job } from "./job.model";

import {
    CreateJobInput,
    UpdateJobInput,
    JobFilters,
    JobStatus
} from "./job.types";


export class JobError extends Error {

    constructor(
        message: string,
        public statusCode: number
    ) {
        super(message);
    }
}


const validateJobId = (jobId: string): void => {

    if (!mongoose.isValidObjectId(jobId)) {
        throw new JobError("Invalid job ID", 400);
    }
};


// Create job
export const createJob = async (
    organizationId: string,
    userId: string,
    data: CreateJobInput
) => {

    return await Job.create({
        ...data,
        organizationId,
        createdBy: userId,
        status: "draft"
    });
};


// Retrieve organization jobs
export const getJobs = async (
    organizationId: string,
    filters: JobFilters
) => {

    const { page, limit, status } = filters;

    const query = {
        organizationId: new mongoose.Types.ObjectId(
            organizationId
        ),
        status: status ?? { $ne: "archived" as const }
    };

    const skip = (page - 1) * limit;

    const [jobs, total] = await Promise.all([

        Job.find(query)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit),

        Job.countDocuments(query)

    ]);

    return {
        jobs,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        }
    };
};

// Retrieve individual job
export const getJobById = async (
    organizationId: string,
    jobId: string
) => {

    validateJobId(jobId);

    const job = await Job.findOne({
        _id: jobId,
        organizationId
    });

    if (!job) {
        throw new JobError("Job not found", 404);
    }

    return job;
};


// Update job
export const updateJob = async (
    organizationId: string,
    jobId: string,
    data: UpdateJobInput
) => {

    validateJobId(jobId);

    const job = await Job.findOneAndUpdate(
        {
            _id: jobId,
            organizationId,
            status: {
                $in: ["draft", "published"]
            }
        },
        {
            $set: data
        },
        {
            new: true,
            runValidators: true
        }
    );

    if (!job) {

        await getJobById(organizationId, jobId);

        throw new JobError(
            "Closed or archived jobs cannot be edited",
            409
        );
    }

    return job;
};


// Allowed status transitions
const allowedTransitions: Record<
    JobStatus,
    JobStatus[]
> = {
    draft: ["published", "archived"],
    published: ["closed"],
    closed: ["archived"],
    archived: []
};


// Update job status
export const updateJobStatus = async (
    organizationId: string,
    jobId: string,
    newStatus: JobStatus
) => {

    const job = await getJobById(
        organizationId,
        jobId
    );

    const currentStatus = job.status as JobStatus;

    if (currentStatus === newStatus) {
        return job;
    }

    if (
        !allowedTransitions[currentStatus]
            .includes(newStatus)
    ) {
        throw new JobError(
            `Cannot change status from ${currentStatus} to ${newStatus}`,
            409
        );
    }

    const updated = await Job.findOneAndUpdate(
        {
            _id: jobId,
            organizationId,
            status: currentStatus
        },
        {
            $set: { status: newStatus }
        },
        {
            new: true,
            runValidators: true
        }
    );

    if (!updated) {
        throw new JobError(
            "Job status changed. Please try again.",
            409
        );
    }

    return updated;
};