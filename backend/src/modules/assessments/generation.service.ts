import { Types, type PipelineStage } from "mongoose";
import type { z } from "zod";
import { Question } from "../questions/question.model";
import { TestCase } from "../testcases/testcase.model";
import { Assessment } from "./assessment.model";
import { AssessmentError, requireOpenJob } from "./assessment.service";
import type { SectionType } from "./assessment.types";
import type { generateAssessmentSchema } from "./assessment.validation";
import { buildSnapshot } from "./publication.service";

type GenerationInput = z.infer<typeof generateAssessmentSchema>;

async function sampleQuestions(organizationId: Types.ObjectId, type: SectionType,
    count: number, difficulty: string, skills: string[]) {
    if (!count) return [];
    const pipeline: PipelineStage[] = [
        { $match: { organizationId, type, difficulty, status: "active", skills: { $in: skills } } },
        { $project: { _id: 1 } }
    ];
    if (type === "coding") {
        // Check both visibility levels before sampling, without loading test contents.
        pipeline.push({
            $lookup: {
                from: TestCase.collection.name,
                localField: "_id", foreignField: "questionId",
                pipeline: [
                    { $match: { organizationId } },
                    { $group: { _id: "$visibility" } }
                ],
                as: "cases"
            }
        }, { $match: { "cases._id": { $all: ["public", "hidden"] } } });
    }
    pipeline.push({ $sample: { size: count } });
    const rows = await Question.aggregate<{ _id: Types.ObjectId }>(pipeline)
        .collation({ locale: "en", strength: 2 });
    return rows.map(row => row._id);
}

export async function generateAssessment(organizationId: string, createdBy: string, input: GenerationInput) {
    const job = await requireOpenJob(organizationId, input.jobId);
    const { mcqCount, codingCount, ...fields } = input;
    const skills = input.skills ?? job.requiredSkills;
    const org = new Types.ObjectId(organizationId);
    const [mcq, coding] = await Promise.all([
        sampleQuestions(org, "mcq", mcqCount, input.difficulty, skills),
        sampleQuestions(org, "coding", codingCount, input.difficulty, skills)
    ]);
    const shortages = [];
    if (mcq.length < mcqCount) shortages.push("MCQ " + mcq.length + "/" + mcqCount);
    if (coding.length < codingCount) shortages.push("coding " + coding.length + "/" + codingCount);
    if (shortages.length) {
        throw new AssessmentError("Insufficient matching questions (available/requested): " +
            shortages.join(", "), 409);
    }

    const sections = [
        { title: "Multiple choice", type: "mcq", questionIds: mcq },
        { title: "Coding", type: "coding", questionIds: coding }
    ].filter(section => section.questionIds.length).map((section, order) => ({ ...section, order }));

    const draft = new Assessment({
        ...fields, skills, organizationId: org, createdBy, sections,
        title: input.title ?? (job.title.slice(0, 139).trimEnd() + " assessment"),
        status: "draft", source: "question-bank"
    });
    // Run the same checks as preview before the single draft insert.
    const validation = await buildSnapshot(draft);
    if (!validation.isReady) throw new AssessmentError(validation.errors.join("; "), 409);
    draft.totalMarks = validation.snapshot.totalMarks;
    return draft.save();
}
