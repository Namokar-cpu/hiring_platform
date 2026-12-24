import mongoose from "mongoose";

import { TestCase } from "./testcase.model";

import { Question } from "../questions/question.model";

import {
    CreateTestCaseInput,
    UpdateTestCaseInput,
    TestCaseFilters
} from "./testcase.types";


export class TestCaseError extends Error {

    constructor(
        message: string,
        public statusCode: number
    ) {
        super(message);
    }
}


// Validate MongoDB ID
const validateId = (
    id: string,
    field: string
): void => {

    if (!mongoose.isValidObjectId(id)) {
        throw new TestCaseError(
            `Invalid ${field}`,
            400
        );
    }
};


// Validate question ownership and type
const validateCodingQuestion = async (
    organizationId: string,
    questionId: string,
    requireActive: boolean = false
) => {

    validateId(questionId, "question ID");

    const question = await Question.findOne({
        _id: questionId,
        organizationId
    });

    if (!question) {
        throw new TestCaseError(
            "Question not found",
            404
        );
    }

    if (question.type !== "coding") {
        throw new TestCaseError(
            "Test cases can only be added to coding questions",
            400
        );
    }

    if (
        requireActive &&
        question.status !== "active"
    ) {
        throw new TestCaseError(
            "Archived questions cannot be modified",
            409
        );
    }

    return question;
};


// Handle duplicate order errors
const handleDuplicateError = (
    error: unknown
): never => {

    if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
    ) {
        throw new TestCaseError(
            "A test case with this order already exists",
            409
        );
    }

    throw error;
};


// Create test case
export const createTestCase = async (
    organizationId: string,
    questionId: string,
    userId: string,
    data: CreateTestCaseInput
) => {

    await validateCodingQuestion(
        organizationId,
        questionId,
        true
    );

    try {

        return await TestCase.create({
            ...data,
            organizationId,
            questionId,
            createdBy: userId
        });

    } catch (error) {
        return handleDuplicateError(error);
    }
};


// Retrieve all test cases
export const getTestCases = async (
    organizationId: string,
    questionId: string,
    filters: TestCaseFilters
) => {

    await validateCodingQuestion(
        organizationId,
        questionId
    );

    const { visibility, page, limit } = filters;

    const query = {
        organizationId:
            new mongoose.Types.ObjectId(
                organizationId
            ),

        questionId:
            new mongoose.Types.ObjectId(
                questionId
            ),

        ...(visibility
            ? { visibility }
            : {})
    };

    const skip = (page - 1) * limit;

    const [testcases, total] = await Promise.all([

        TestCase.find(query)
            .sort({ order: 1, _id: 1 })
            .skip(skip)
            .limit(limit),

        TestCase.countDocuments(query)

    ]);

    return {
        testcases,

        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        }
    };
};


// Retrieve individual test case
export const getTestCaseById = async (
    organizationId: string,
    questionId: string,
    testcaseId: string
) => {

    await validateCodingQuestion(
        organizationId,
        questionId
    );

    validateId(testcaseId, "test case ID");

    const testcase = await TestCase.findOne({
        _id: testcaseId,
        organizationId,
        questionId
    });

    if (!testcase) {
        throw new TestCaseError(
            "Test case not found",
            404
        );
    }

    return testcase;
};


// Update test case
export const updateTestCase = async (
    organizationId: string,
    questionId: string,
    testcaseId: string,
    data: UpdateTestCaseInput
) => {

    await validateCodingQuestion(
        organizationId,
        questionId,
        true
    );

    validateId(testcaseId, "test case ID");

    try {

        const testcase =
            await TestCase.findOneAndUpdate(
                {
                    _id: testcaseId,
                    organizationId,
                    questionId
                },
                {
                    $set: data
                },
                {
                    new: true,
                    runValidators: true
                }
            );

        if (!testcase) {
            throw new TestCaseError(
                "Test case not found",
                404
            );
        }

        return testcase;

    } catch (error) {
        return handleDuplicateError(error);
    }
};


// Delete test case
export const deleteTestCase = async (
    organizationId: string,
    questionId: string,
    testcaseId: string
) => {

    await validateCodingQuestion(
        organizationId,
        questionId,
        true
    );

    validateId(testcaseId, "test case ID");

    const testcase =
        await TestCase.findOneAndDelete({
            _id: testcaseId,
            organizationId,
            questionId
        });

    if (!testcase) {
        throw new TestCaseError(
            "Test case not found",
            404
        );
    }

    return testcase;
};