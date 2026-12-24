import mongoose from "mongoose";

import { Assessment } from "./assessment.model";

import { Question } from "../questions/question.model";

import { AssessmentError } from "./assessment.service";

import {
    CreateSectionInput,
    UpdateSectionInput,
    AssignQuestionsInput,
    ReorderQuestionsInput
} from "./section.types";


// Validate MongoDB ObjectId
const validateId = (
    id: string,
    field: string
): void => {

    if (!mongoose.isValidObjectId(id)) {
        throw new AssessmentError(
            `Invalid ${field}`,
            400
        );
    }
};


// Retrieve editable assessment
const getDraftAssessment = async (
    organizationId: string,
    assessmentId: string
) => {

    validateId(assessmentId, "assessment ID");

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

    if (assessment.status !== "draft") {
        throw new AssessmentError(
            "Only draft assessments can be modified",
            409
        );
    }

    return assessment;
};


type AssessmentDocument = Awaited<
    ReturnType<typeof getDraftAssessment>
>;


// Retrieve section from assessment
const getSection = (
    assessment: AssessmentDocument,
    sectionId: string
) => {

    validateId(sectionId, "section ID");

    const section = assessment.sections.id(
        sectionId
    );

    if (!section) {
        throw new AssessmentError(
            "Section not found",
            404
        );
    }

    return section;
};


// Calculate total marks
const calculateTotalMarks = async (
    assessment: AssessmentDocument
): Promise<number> => {

    const questionIds = assessment.sections.flatMap(
        section => section.questionIds
    );

    if (questionIds.length === 0) {
        return 0;
    }

    const questions = await Question.find({
        _id: {
            $in: questionIds
        },
        organizationId: assessment.organizationId
    }).select("marks");

    if (questions.length !== questionIds.length) {
        throw new AssessmentError(
            "Assessment contains invalid question references",
            409
        );
    }

    return questions.reduce(
        (total, question) => total + question.marks,
        0
    );
};


// Save assessment with concurrency protection
const saveAssessment = async (
    assessment: AssessmentDocument
) => {

    assessment.totalMarks =
        await calculateTotalMarks(assessment);

    const updated = await Assessment.findOneAndUpdate(
        {
            _id: assessment._id,
            organizationId: assessment.organizationId,
            status: "draft",
            __v: assessment.__v
        },
        {
            $set: {
                sections: assessment.sections.map(
                    section => section.toObject()
                ),
                totalMarks: assessment.totalMarks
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

    if (!updated) {
        throw new AssessmentError(
            "Assessment changed. Please refresh and try again.",
            409
        );
    }

    return updated;
};


// Add section
export const addSection = async (
    organizationId: string,
    assessmentId: string,
    data: CreateSectionInput
) => {

    const assessment = await getDraftAssessment(
        organizationId,
        assessmentId
    );

    if (assessment.sections.length >= 20) {
        throw new AssessmentError(
            "Maximum 20 sections are allowed",
            400
        );
    }

    const duplicateOrder = assessment.sections.some(
        section => section.order === data.order
    );

    if (duplicateOrder) {
        throw new AssessmentError(
            "A section with this order already exists",
            409
        );
    }

    assessment.sections.push({
        ...data,
        questionIds: []
    });

    return await saveAssessment(assessment);
};


// Update section
export const updateSection = async (
    organizationId: string,
    assessmentId: string,
    sectionId: string,
    data: UpdateSectionInput
) => {

    const assessment = await getDraftAssessment(
        organizationId,
        assessmentId
    );

    const section = getSection(
        assessment,
        sectionId
    );

    if (data.order !== undefined) {

        const duplicateOrder =
            assessment.sections.some(
                item =>
                    item._id.toString() !==
                    section._id.toString() &&
                    item.order === data.order
            );

        if (duplicateOrder) {
            throw new AssessmentError(
                "A section with this order already exists",
                409
            );
        }

        section.order = data.order;
    }

    if (data.title !== undefined) {
        section.title = data.title;
    }

    return await saveAssessment(assessment);
};


// Remove section
export const removeSection = async (
    organizationId: string,
    assessmentId: string,
    sectionId: string
) => {

    const assessment = await getDraftAssessment(
        organizationId,
        assessmentId
    );

    const section = getSection(
        assessment,
        sectionId
    );

    section.deleteOne();

    return await saveAssessment(assessment);
};


// Assign questions to section
export const assignQuestions = async (
    organizationId: string,
    assessmentId: string,
    sectionId: string,
    data: AssignQuestionsInput
) => {

    const assessment = await getDraftAssessment(
        organizationId,
        assessmentId
    );

    const section = getSection(
        assessment,
        sectionId
    );

    const existingQuestionIds = new Set(
        assessment.sections.flatMap(
            item => item.questionIds.map(
                id => id.toString()
            )
        )
    );

    const duplicate = data.questionIds.some(
        id => existingQuestionIds.has(id)
    );

    if (duplicate) {
        throw new AssessmentError(
            "Question already exists in this assessment",
            409
        );
    }

    if (
        existingQuestionIds.size +
        data.questionIds.length > 100
    ) {
        throw new AssessmentError(
            "Maximum 100 questions per assessment",
            400
        );
    }

    const questions = await Question.find({
        _id: {
            $in: data.questionIds.map(
                id => new mongoose.Types.ObjectId(id)
            )
        },
        organizationId:
            new mongoose.Types.ObjectId(
                organizationId
            ),
        status: "active"
    });

    if (
        questions.length !==
        data.questionIds.length
    ) {
        throw new AssessmentError(
            "One or more active questions were not found",
            404
        );
    }

    const invalidType = questions.some(
        question => question.type !== section.type
    );

    if (invalidType) {
        throw new AssessmentError(
            "Question type must match section type",
            400
        );
    }

    section.questionIds.push(
        ...data.questionIds.map(
            id => new mongoose.Types.ObjectId(id)
        )
    );

    return await saveAssessment(assessment);
};


// Remove assigned question
export const removeQuestion = async (
    organizationId: string,
    assessmentId: string,
    sectionId: string,
    questionId: string
) => {

    validateId(questionId, "question ID");

    const assessment = await getDraftAssessment(
        organizationId,
        assessmentId
    );

    const section = getSection(
        assessment,
        sectionId
    );

    const normalizedId =
        new mongoose.Types.ObjectId(
            questionId
        ).toString();

    const exists = section.questionIds.some(
        id => id.toString() === normalizedId
    );

    if (!exists) {
        throw new AssessmentError(
            "Question not found in this section",
            404
        );
    }

    section.questionIds = section.questionIds.filter(
    id => id.toString() !== normalizedId
);

    return await saveAssessment(assessment);
};


// Reorder assigned questions
export const reorderQuestions = async (
    organizationId: string,
    assessmentId: string,
    sectionId: string,
    data: ReorderQuestionsInput
) => {

    const assessment = await getDraftAssessment(
        organizationId,
        assessmentId
    );

    const section = getSection(
        assessment,
        sectionId
    );

    const existingIds = new Set(
        section.questionIds.map(
            id => id.toString()
        )
    );

    const validOrder =
        data.questionIds.length === existingIds.size &&
        data.questionIds.every(
            id => existingIds.has(id)
        );

    if (!validOrder) {
        throw new AssessmentError(
            "Provide all existing question IDs in the new order",
            400
        );
    }

    section.questionIds.splice(
        0,
        section.questionIds.length,
        ...data.questionIds.map(
            id => new mongoose.Types.ObjectId(id)
        )
    );

    return await saveAssessment(assessment);
};