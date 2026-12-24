import mongoose from "mongoose";

import { Assessment } from "./assessment.model";
import { Job } from "../jobs/job.model";

import {
    CreateAssessmentInput,
    UpdateAssessmentInput,
    AssessmentFilters
} from "./assessment.types";


export class AssessmentError extends Error {

    constructor(
        message: string,
        public statusCode: number
    ) {
        super(message);
    }
}


const validateAssessmentId = (
    assessmentId: string
): void => {

    if (!mongoose.isValidObjectId(assessmentId)) {
        throw new AssessmentError(
            "Invalid assessment ID",
            400
        );
    }
};


export async function requireOpenJob(organizationId: string, jobId: string) {
    const job = await Job.findOne({ _id: jobId, organizationId });
    if (!job) throw new AssessmentError("Job not found", 404);
    if (job.status === "closed" || job.status === "archived") {
        throw new AssessmentError("Cannot create assessment for a closed or archived job", 409);
    }
    return job;
}

// Create assessment
export const createAssessment = async (
    organizationId: string,
    userId: string,
    data: CreateAssessmentInput
) => {

    await requireOpenJob(organizationId, data.jobId);

    return await Assessment.create({
        ...data,
        organizationId,
        createdBy: userId,
        status: "draft",
        source: "manual",
        totalMarks: 0,
        version: 1
    });
};


// Retrieve all assessments
export const getAssessments = async (
    organizationId: string,
    filters: AssessmentFilters
) => {

    const { page, limit, status, jobId } = filters;

    const query = {
        organizationId:
            new mongoose.Types.ObjectId(organizationId),

        status: status ?? {
            $ne: "archived" as const
        },

        ...(jobId
            ? {
                jobId: new mongoose.Types.ObjectId(
                    jobId
                )
            }
            : {})
    };

    const skip = (page - 1) * limit;

    const [assessments, total] = await Promise.all([

        Assessment.find(query)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit),

        Assessment.countDocuments(query)

    ]);

    return {
        assessments,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        }
    };
};


// Retrieve individual assessment
export const getAssessmentById = async (
    organizationId: string,
    assessmentId: string
) => {

    validateAssessmentId(assessmentId);

    const assessment = await Assessment.findOne({
        _id: assessmentId,
        organizationId
    });

    if (!assessment) {
        throw new AssessmentError(
            "Assessment not found",
            404
        );
    }

    return assessment;
};


// Update assessment
export const updateAssessment = async (
    organizationId: string,
    assessmentId: string,
    data: UpdateAssessmentInput
) => {

    validateAssessmentId(assessmentId);

    const assessment =
        await Assessment.findOneAndUpdate(
            {
                _id: assessmentId,
                organizationId,
                status: "draft"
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

    if (!assessment) {

        await getAssessmentById(
            organizationId,
            assessmentId
        );

        throw new AssessmentError(
            "Only draft assessments can be edited",
            409
        );
    }

    return assessment;
};


// Archive assessment
export const archiveAssessment = async (
    organizationId: string,
    assessmentId: string
) => {

    validateAssessmentId(assessmentId);

    const assessment =
        await Assessment.findOneAndUpdate(
            {
                _id: assessmentId,
                organizationId
            },
            {
    $set: {
        status: "archived"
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

    if (!assessment) {
        throw new AssessmentError(
            "Assessment not found",
            404
        );
    }

    return assessment;
};