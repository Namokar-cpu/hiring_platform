import { isCodingLanguage } from "../questions/question.types";
import mongoose, { ClientSession } from "mongoose";

import { Assessment } from "./assessment.model";
import { AssessmentError } from "./assessment.service";

import { Question } from "../questions/question.model";
import { TestCase } from "../testcases/testcase.model";
import { Job } from "../jobs/job.model";

import { AssessmentPublication } from "./publication.model";

import {
    AssessmentSnapshotData,
    SnapshotSection,
    SnapshotQuestion
} from "./publication.types";


// Validate MongoDB ObjectId

const validateId = (id: string, field: string): void => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AssessmentError(
            `Invalid ${field}`,
            400
        );
    }
};


// Get assessment

const getAssessment = async (
    organizationId: string,
    assessmentId: string,
    session?: ClientSession
) => {
    validateId(organizationId, "organization ID");
    validateId(assessmentId, "assessment ID");

    const query = Assessment.findOne({
        _id: assessmentId,
        organizationId
    });

    if (session) {
        query.session(session);
    }

    const assessment = await query;

    if (!assessment) {
        throw new AssessmentError(
            "Assessment not found",
            404
        );
    }

    return assessment;
};

type AssessmentDocument = Awaited<
    ReturnType<typeof getAssessment>
>;


// Build assessment snapshot

export const buildSnapshot = async (
    assessment: AssessmentDocument,
    session?: ClientSession
) => {

    const errors: string[] = [];

    const sections: SnapshotSection[] = [];

    let totalMarks = 0;
    let totalQuestions = 0;

    const usedQuestionIds = new Set<string>();

    const usedSectionOrders = new Set<number>();


    // Validate job

    const jobQuery = Job.findOne({
        _id: assessment.jobId,
        organizationId: assessment.organizationId
    });

    if (session) {
        jobQuery.session(session);
    }

    const job = await jobQuery;

    if (!job) {
        errors.push("Associated job does not exist");
    } else if (
        job.status === "closed" ||
        job.status === "archived"
    ) {
        errors.push(
            "Associated job is closed or archived"
        );
    }


    // Validate assessment sections

    if (assessment.sections.length === 0) {
        errors.push(
            "Assessment must contain at least one section"
        );
    }

    const sortedSections = [...assessment.sections].sort(
        (a, b) => a.order - b.order
    );


    // Process each section

    for (const section of sortedSections) {

        const snapshotQuestions: SnapshotQuestion[] = [];

        if (usedSectionOrders.has(section.order)) {
            errors.push(
                `Duplicate section order: ${section.order}`
            );
        }

        usedSectionOrders.add(section.order);

        if (section.questionIds.length === 0) {
            errors.push(
                `Section "${section.title}" has no questions`
            );
        }


        // Process each question

        for (const questionId of section.questionIds) {

            const id = questionId.toString();

            if (usedQuestionIds.has(id)) {
                errors.push(
                    `Duplicate question: ${id}`
                );

                continue;
            }

            usedQuestionIds.add(id);

            const questionQuery = Question.findOne({
                _id: questionId,
                organizationId: assessment.organizationId,
                status: "active"
            });

            if (session) {
                questionQuery.session(session);
            }

            const question = await questionQuery;

            if (!question) {
                errors.push(
                    `Question ${id} is missing or archived`
                );

                continue;
            }

            if (question.type !== section.type) {
                errors.push(
                    `Question "${question.title}" does not match section type`
                );

                continue;
            }

            if (
                !Number.isInteger(question.marks) ||
                question.marks < 1 ||
                question.marks > 100
            ) {
                errors.push(
                    `Invalid marks for "${question.title}"`
                );

                continue;
            }


            const snapshotQuestion: SnapshotQuestion = {
                questionId: id,
                title: question.title,
                statement: question.statement,
                type: section.type as "mcq" | "coding",
                difficulty: question.difficulty,
                skills: [...question.skills],
                marks: question.marks
            };


            // Validate MCQ question

            if (question.type === "mcq") {

                if (!question.mcq) {
                    errors.push(
                        `MCQ data missing for "${question.title}"`
                    );

                    continue;
                }

                const options = [...question.mcq.options];

                const correctIndex =
                    question.mcq.correctOptionIndex;

                const uniqueOptions = new Set(
                    options.map(
                        option => option.trim().toLowerCase()
                    )
                );

                if (
                    options.length < 2 ||
                    options.length > 6 ||
                    options.some(option => !option.trim()) ||
                    uniqueOptions.size !== options.length ||
                    !Number.isInteger(correctIndex) ||
                    correctIndex < 0 ||
                    correctIndex >= options.length
                ) {
                    errors.push(
                        `Invalid MCQ options for "${question.title}"`
                    );

                    continue;
                }

                snapshotQuestion.mcq = {
                    options,
                    correctOptionIndex: correctIndex,
                    explanation:
                        question.mcq.explanation ?? ""
                };
            }


            // Validate coding question

            if (question.type === "coding") {

                if (!question.coding) {
                    errors.push(
                        `Coding data missing for "${question.title}"`
                    );

                    continue;
                }

                const language = question.coding.language;

                const allowedLanguages = question.coding.allowedLanguages ?? [language];
                if (!isCodingLanguage(language) || !allowedLanguages.includes(language)
                    || !allowedLanguages.every(isCodingLanguage)) {
                    errors.push(
                        `Unsupported language for "${question.title}"`
                    );

                    continue;
                }

                const testcaseQuery = TestCase.find({
                    organizationId: assessment.organizationId,
                    questionId: question._id
                }).sort({ order: 1 });

                if (session) {
                    testcaseQuery.session(session);
                }

                const testCases = await testcaseQuery;

                const publicCount = testCases.filter(
                    test => test.visibility === "public"
                ).length;

                const hiddenCount = testCases.filter(
                    test => test.visibility === "hidden"
                ).length;

                if (publicCount === 0) {
                    errors.push(
                        `"${question.title}" requires a public test case`
                    );
                }

                if (hiddenCount === 0) {
                    errors.push(
                        `"${question.title}" requires a hidden test case`
                    );
                }

                for (const test of testCases) {
                    try {
                        const input = JSON.parse(test.input);

                        JSON.parse(test.expectedOutput);

                        if (!Array.isArray(input)) {
                            throw new Error("Invalid input");
                        }

                        if (
                            test.visibility !== "public" &&
                            test.visibility !== "hidden"
                        ) {
                            throw new Error("Invalid visibility");
                        }
                    } catch {
                        errors.push(
                            `Invalid test case ${test._id} for "${question.title}"`
                        );
                    }
                }

                snapshotQuestion.coding = {
                    inputFormat: question.coding.inputFormat,
                    outputFormat: question.coding.outputFormat,
                    constraints: [
                        ...question.coding.constraints
                    ],
                    language,
                    allowedLanguages: [...allowedLanguages],
                    starterCode:
                        question.coding.starterCode ?? "",

                    testCases: testCases.map(test => ({
                        input: test.input,
                        expectedOutput: test.expectedOutput,
                        visibility:
                            test.visibility as "public" | "hidden",
                        order: test.order,
                        explanation: test.explanation ?? ""
                    }))
                };
            }

            snapshotQuestions.push(snapshotQuestion);

            totalMarks += question.marks;
            totalQuestions++;
        }

        sections.push({
            sectionId: section._id.toString(),
            title: section.title,
            type: section.type as "mcq" | "coding",
            order: section.order,
            questions: snapshotQuestions
        });
    }


    // Final validation

    if (totalQuestions === 0) {
        errors.push(
            "Assessment must contain at least one valid question"
        );
    }

    if (totalQuestions > 100) {
        errors.push(
            "Assessment cannot contain more than 100 questions"
        );
    }

    if (totalMarks <= 0) {
        errors.push(
            "Assessment total marks must be greater than zero"
        );
    }


    const snapshot: AssessmentSnapshotData = {
        title: assessment.title,
        description: assessment.description ?? "",
        instructions: assessment.instructions ?? "",
        durationMinutes: assessment.durationMinutes,
        difficulty: assessment.difficulty,
        skills: [...assessment.skills],
        totalMarks,
        totalQuestions,
        sections
    };


    // Conservative snapshot size limit

    const snapshotSize = Buffer.byteLength(
        JSON.stringify(snapshot),
        "utf8"
    );

    if (snapshotSize > 8 * 1024 * 1024) {
        errors.push(
            "Assessment snapshot exceeds the supported size limit"
        );
    }

    return {
        isReady: errors.length === 0,
        errors,
        snapshot
    };
};


// Preview assessment

export const previewAssessment = async (
    organizationId: string,
    assessmentId: string
) => {

    const assessment = await getAssessment(
        organizationId,
        assessmentId
    );

    if (assessment.publishedAt) {

        const publication =
            await AssessmentPublication.findOne({
                organizationId,
                assessmentId,
                version: assessment.version
            });

        if (!publication) {
            throw new AssessmentError(
                "Published snapshot not found",
                409
            );
        }

        return {
            assessmentId: assessment._id,
            status: assessment.status,
            version: assessment.version,
            isReady: true,
            errors: [],
            snapshot: publication.snapshot
        };
    }

    if (assessment.status !== "draft") {
        throw new AssessmentError(
            "Only draft or previously published assessments can be previewed",
            409
        );
    }

    const result = await buildSnapshot(assessment);

    return {
        assessmentId: assessment._id,
        status: assessment.status,
        version: assessment.version,
        ...result
    };
};


// Publish assessment

export const publishAssessment = async (
    organizationId: string,
    assessmentId: string,
    userId: string
) => {

    validateId(userId, "user ID");

    const session = await mongoose.startSession();

    try {

        const result = await session.withTransaction(
            async () => {

                const assessment = await getAssessment(
                    organizationId,
                    assessmentId,
                    session
                );

                if (assessment.status !== "draft") {
                    throw new AssessmentError(
                        "Only draft assessments can be published",
                        409
                    );
                }

                const validation = await buildSnapshot(
                    assessment,
                    session
                );

                if (!validation.isReady) {
                    throw new AssessmentError(
                        validation.errors.join("; "),
                        400
                    );
                }

                const publishedAt = new Date();


                // Save immutable publication

                const [publication] =
                    await AssessmentPublication.create(
                        [
                            {
                                organizationId:
                                    assessment.organizationId,

                                assessmentId:
                                    assessment._id,

                                jobId:
                                    assessment.jobId,

                                publishedBy:
                                    userId,

                                version:
                                    assessment.version,

                                publishedAt,

                                snapshot:
                                    validation.snapshot
                            }
                        ],
                        { session }
                    );


                // Update assessment status

                const updatedAssessment =
                    await Assessment.findOneAndUpdate(
                        {
                            _id: assessment._id,
                            organizationId:
                                assessment.organizationId,

                            status: "draft",
                            __v: assessment.__v
                        },
                        {
                            $set: {
                                status: "published",

                                totalMarks:
                                    validation.snapshot.totalMarks,

                                publishedAt
                            },

                            $inc: {
                                __v: 1
                            }
                        },
                        {
                            new: true,
                            runValidators: true,
                            session
                        }
                    );

                if (!updatedAssessment) {
                    throw new AssessmentError(
                        "Assessment changed. Please refresh and try again.",
                        409
                    );
                }

                return {
                    assessment: updatedAssessment,
                    publicationId: publication._id,
                    version: publication.version,
                    publishedAt: publication.publishedAt,
                    totalQuestions:
                        validation.snapshot.totalQuestions,
                    totalMarks:
                        validation.snapshot.totalMarks
                };
            },
            {
                readConcern: {
                    level: "snapshot"
                },

                writeConcern: {
                    w: "majority"
                }
            }
        );

        if (!result) {
            throw new AssessmentError(
                "Assessment publication failed",
                500
            );
        }

        return result;

    } catch (error) {

        if (
            error instanceof mongoose.mongo.MongoServerError &&
            error.code === 11000
        ) {
            throw new AssessmentError(
                "This assessment version is already published",
                409
            );
        }

        throw error;

    } finally {

        await session.endSession();
    }
};
