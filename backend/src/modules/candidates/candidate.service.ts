import mongoose from "mongoose";

import { Candidate } from "./candidate.model";

import { Job } from "../jobs/job.model";

import {
    CreateCandidateInput,
    UpdateCandidateInput,
    CandidateFilters,
    CandidateStatus
} from "./candidate.types";


// Custom candidate error

export class CandidateError extends Error {

    constructor(
        message: string,
        public statusCode: number
    ) {
        super(message);
        this.name = "CandidateError";
    }
}


// Validate MongoDB ID

const validateId = (
    id: string,
    field: string
): void => {

    if (!mongoose.isValidObjectId(id)) {

        throw new CandidateError(
            `Invalid ${field}`,
            400
        );
    }
};


// Escape regex characters for safe search

const escapeRegex = (value: string): string => {

    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );
};


// Handle duplicate candidate error

const handleDuplicateError = (
    error: unknown
): never => {

    if (
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === 11000
    ) {

        throw new CandidateError(
            "Candidate has already applied for this job",
            409
        );
    }

    throw error;
};


// Create candidate

export const createCandidate = async (
    organizationId: string,
    userId: string,
    data: CreateCandidateInput
) => {

    validateId(organizationId, "organization ID");
    validateId(userId, "user ID");
    validateId(data.jobId, "job ID");


    // Check associated job

    const job = await Job.findOne({

        _id: data.jobId,
        organizationId

    });

    if (!job) {

        throw new CandidateError(
            "Job not found",
            404
        );
    }

    if (
        job.status === "closed" ||
        job.status === "archived"
    ) {

        throw new CandidateError(
            "Cannot add candidates to a closed or archived job",
            409
        );
    }


    // Normalize email

    const email = data.email
        .trim()
        .toLowerCase();


    // Check existing application

    const existingCandidate =
        await Candidate.findOne({

            organizationId,
            jobId: data.jobId,
            email

        });

    if (existingCandidate) {

        throw new CandidateError(
            "Candidate has already applied for this job",
            409
        );
    }


    // Create candidate

    try {

        const candidate = await Candidate.create({

            ...data,

            email,

            organizationId,

            createdBy: userId,

            status: "applied",

            isActive: true

        });

        return candidate;

    } catch (error) {

        return handleDuplicateError(error);
    }
};


// Get all candidates

export const getCandidates = async (
    organizationId: string,
    filters: CandidateFilters
) => {

    validateId(
        organizationId,
        "organization ID"
    );

    const query: {
    organizationId: mongoose.Types.ObjectId;
    isActive: boolean;
    jobId?: mongoose.Types.ObjectId;
    status?: CandidateStatus;
    $or?: {
        name?: { $regex: string; $options: string };
        email?: { $regex: string; $options: string };
    }[];
} = {
    organizationId: new mongoose.Types.ObjectId(organizationId),
    isActive: true
};


    // Filter by job

    if (filters.jobId) {

        validateId(
            filters.jobId,
            "job ID"
        );

        query.jobId =
            new mongoose.Types.ObjectId(
                filters.jobId
            );
    }


    // Filter by status

    if (filters.status) {

        query.status = filters.status;
    }


    // Search by name or email

    if (filters.search) {

        const search = escapeRegex(
            filters.search
        );

        query.$or = [

            {
                name: {
                    $regex: search,
                    $options: "i"
                }
            },

            {
                email: {
                    $regex: search,
                    $options: "i"
                }
            }
        ];
    }


    // Pagination

    const skip =
        (filters.page - 1) * filters.limit;


    const [candidates, total] =
        await Promise.all([

            Candidate.find(query)
                .populate(
                    "jobId",
                    "title department status"
                )
                .sort({
                    createdAt: -1,
                    _id: -1
                })
                .skip(skip)
                .limit(filters.limit),

            Candidate.countDocuments(query)

        ]);


    return {

        candidates,

        pagination: {

            page: filters.page,

            limit: filters.limit,

            total,

            totalPages: Math.ceil(
                total / filters.limit
            )
        }
    };
};


// Get candidate by ID

export const getCandidateById = async (
    organizationId: string,
    candidateId: string
) => {

    validateId(
        organizationId,
        "organization ID"
    );

    validateId(
        candidateId,
        "candidate ID"
    );

    const candidate = await Candidate.findOne({

        _id: candidateId,

        organizationId,

        isActive: true

    }).populate(
        "jobId",
        "title department status"
    );

    if (!candidate) {

        throw new CandidateError(
            "Candidate not found",
            404
        );
    }

    return candidate;
};


// Update candidate profile

export const updateCandidate = async (
    organizationId: string,
    candidateId: string,
    data: UpdateCandidateInput
) => {

    validateId(
        organizationId,
        "organization ID"
    );

    validateId(
        candidateId,
        "candidate ID"
    );

    const candidate = await Candidate.findOne({

        _id: candidateId,

        organizationId,

        isActive: true
    });

    if (!candidate) {

        throw new CandidateError(
            "Candidate not found",
            404
        );
    }


    const terminalStatuses = [
        "hired",
        "rejected",
        "withdrawn"
    ];

    if (
        terminalStatuses.includes(
            candidate.status
        )
    ) {

        throw new CandidateError(
            "Cannot modify a finalized application",
            409
        );
    }


    // Check email update

    if (data.email) {

        data.email = data.email
            .trim()
            .toLowerCase();

        if (data.email !== candidate.email) {

            if (candidate.status !== "applied") {

                throw new CandidateError(
                    "Email cannot be changed after the invitation stage",
                    409
                );
            }

            const existingCandidate =
                await Candidate.findOne({

                    _id: {
                        $ne: candidateId
                    },

                    organizationId,

                    jobId: candidate.jobId,

                    email: data.email

                });

            if (existingCandidate) {

                throw new CandidateError(
                    "Candidate email already exists for this job",
                    409
                );
            }
        }
    }


    try {

        const updatedCandidate =
            await Candidate.findOneAndUpdate(

                {
                    _id: candidateId,

                    organizationId,

                    isActive: true,

                    __v: candidate.__v
                },

                {
                    $set: data,

                    $inc: {
                        __v: 1
                    }
                },

                {
                    new: true,

                    runValidators: true
                }
            );

        if (!updatedCandidate) {

            throw new CandidateError(
                "Candidate changed. Please refresh and try again.",
                409
            );
        }

        return updatedCandidate;

    } catch (error) {

        return handleDuplicateError(error);
    }
};


// Allowed recruiter-controlled status transitions

const allowedTransitions: Record<
    CandidateStatus,
    CandidateStatus[]
> = {

    applied: [
        "rejected",
        "withdrawn"
    ],

    invited: [
        "rejected",
        "withdrawn"
    ],

    "assessment-in-progress": [
        "withdrawn"
    ],

    "assessment-completed": [
        "shortlisted",
        "rejected",
        "withdrawn"
    ],

    shortlisted: [
        "rejected",
        "withdrawn"
    ],

    interview: [
        "hired",
        "rejected",
        "withdrawn"
    ],

    hired: [],

    rejected: [],

    withdrawn: []
};


// Update candidate application status

export const updateCandidateStatus = async (
    organizationId: string,
    candidateId: string,
    newStatus: CandidateStatus
) => {

    validateId(
        organizationId,
        "organization ID"
    );

    validateId(
        candidateId,
        "candidate ID"
    );

    const candidate = await Candidate.findOne({

        _id: candidateId,

        organizationId,

        isActive: true

    });

    if (!candidate) {

        throw new CandidateError(
            "Candidate not found",
            404
        );
    }

    const currentStatus =
        candidate.status as CandidateStatus;


    // Return unchanged if status is already set

    if (currentStatus === newStatus) {

        return candidate;
    }


    // Validate status transition

    const allowed =
        allowedTransitions[currentStatus] ?? [];

    if (!allowed.includes(newStatus)) {

        throw new CandidateError(
            `Cannot change candidate status from ${currentStatus} to ${newStatus}`,
            409
        );
    }


    // Update status

    const updatedCandidate =
        await Candidate.findOneAndUpdate(

            {
                _id: candidateId,

                organizationId,

                isActive: true,

                status: currentStatus,

                __v: candidate.__v
            },

            {
                $set: {

                    status: newStatus,

                    statusUpdatedAt: new Date()
                },

                $inc: {
                    __v: 1
                }
            },

            {
                new: true,

                runValidators: true
            }
        );

    if (!updatedCandidate) {

        throw new CandidateError(
            "Candidate status changed. Please try again.",
            409
        );
    }

    return updatedCandidate;
};


// Archive candidate

export const archiveCandidate = async (
    organizationId: string,
    candidateId: string
) => {

    validateId(
        organizationId,
        "organization ID"
    );

    validateId(
        candidateId,
        "candidate ID"
    );

    const candidate = await Candidate.findOne({

        _id: candidateId,

        organizationId,

        isActive: true

    });

    if (!candidate) {

        throw new CandidateError(
            "Candidate not found",
            404
        );
    }

    const allowedStatuses = [
        "applied",
        "hired",
        "rejected",
        "withdrawn"
    ];

    if (
        !allowedStatuses.includes(
            candidate.status
        )
    ) {

        throw new CandidateError(
            "Cannot archive an active recruitment process",
            409
        );
    }


    const archivedCandidate =
        await Candidate.findOneAndUpdate(

            {
                _id: candidateId,

                organizationId,

                isActive: true,

                __v: candidate.__v
            },

            {
                $set: {
                    isActive: false
                },

                $inc: {
                    __v: 1
                }
            },

            {
                new: true,

                runValidators: true
            }
        );

    if (!archivedCandidate) {

        throw new CandidateError(
            "Candidate changed. Please try again.",
            409
        );
    }

    return archivedCandidate;
};