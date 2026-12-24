import mongoose from "mongoose";

import { Question } from "./question.model";

import {
    CreateQuestionInput,
    UpdateQuestionInput,
    QuestionFilters
} from "./question.types";


export class QuestionError extends Error {

    constructor(
        message: string,
        public statusCode: number
    ) {
        super(message);
    }
}


const validateQuestionId = (
    questionId: string
): void => {

    if (!mongoose.isValidObjectId(questionId)) {
        throw new QuestionError(
            "Invalid question ID",
            400
        );
    }
};


// Create question
export const createQuestion = async (
    organizationId: string,
    userId: string,
    data: CreateQuestionInput
) => {

    return await Question.create({
        ...data,
        organizationId,
        createdBy: userId,
        source: "manual",
        status: "active"
    });
};


// Retrieve all questions
export const getQuestions = async (
    organizationId: string,
    filters: QuestionFilters
) => {

    const {
        type,
        difficulty,
        status,
        skill,
        page,
        limit
    } = filters;

    const query = {

        organizationId:
            new mongoose.Types.ObjectId(
                organizationId
            ),

        status: status ?? "active",

        ...(type ? { type } : {}),

        ...(difficulty ? { difficulty } : {}),

        ...(skill ? { skills: skill } : {})
    };

    const skip = (page - 1) * limit;

    const [questions, total] = await Promise.all([

        Question.find(query)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit),

        Question.countDocuments(query)

    ]);

    return {
        questions,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        }
    };
};


// Retrieve question details
export const getQuestionById = async (
    organizationId: string,
    questionId: string
) => {

    validateQuestionId(questionId);

    const question = await Question.findOne({
        _id: questionId,
        organizationId
    });

    if (!question) {
        throw new QuestionError(
            "Question not found",
            404
        );
    }

    return question;
};


// Update question
export const updateQuestion = async (
    organizationId: string,
    questionId: string,
    data: UpdateQuestionInput
) => {

    const existing = await getQuestionById(
        organizationId,
        questionId
    );

    if (existing.status === "archived") {
        throw new QuestionError(
            "Archived questions cannot be edited",
            409
        );
    }

    if (existing.type !== data.type) {
        throw new QuestionError(
            "Question type cannot be changed",
            409
        );
    }

    const question = await Question.findOneAndUpdate(
        {
            _id: questionId,
            organizationId,
            status: "active",
            type: data.type
        },
        {
            $set: data
        },
        {
            new: true,
            runValidators: true
        }
    );

    if (!question) {
        throw new QuestionError(
            "Question state changed",
            409
        );
    }

    return question;
};


// Archive question
export const archiveQuestion = async (
    organizationId: string,
    questionId: string
) => {

    validateQuestionId(questionId);

    const question = await Question.findOneAndUpdate(
        {
            _id: questionId,
            organizationId
        },
        {
            $set: {
                status: "archived"
            }
        },
        {
            new: true,
            runValidators: true
        }
    );

    if (!question) {
        throw new QuestionError(
            "Question not found",
            404
        );
    }

    return question;
};