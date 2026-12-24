import { isDeepStrictEqual } from "node:util";
import { isCodingLanguage } from "../../../backend/src/modules/questions/question.types";
import { Attempt } from "../../../backend/src/modules/attempts/attempt.model";
import { AssessmentPublication } from "../../../backend/src/modules/assessments/publication.model";
import type { AssessmentSnapshotData } from "../../../backend/src/modules/assessments/publication.types";
import { gradeSubmission, type CaseCounts } from "../../../backend/src/modules/submissions/grading";
import type { Sandbox } from "../sandbox/sandbox.interface";

export async function evaluate(snapshot: AssessmentSnapshotData, answers: ReadonlyMap<string, unknown>,
    run: Sandbox, languages: ReadonlyMap<string, string> = new Map()) {
    const counts = new Map<string, CaseCounts>();
    for (const question of snapshot.sections.flatMap(section => section.questions)) {
        const source = answers.get(question.questionId);
        if (question.type !== "coding" || typeof source !== "string" || !source.trim()) continue;
        const coding = question.coding;
        if (!coding?.testCases.length) throw new Error("Missing published tests");
        const language = languages.get(question.questionId) ?? coding.language;
        if (!isCodingLanguage(language) || !(coding.allowedLanguages ?? [coding.language]).includes(language)) {
            throw new Error("Invalid submitted language");
        }
        let passedTests = 0;
        for (const test of coding.testCases) {
            const args = JSON.parse(test.input);
            if (!Array.isArray(args)) throw new Error("Invalid published input");
            const expected = JSON.parse(test.expectedOutput);
            const result = await run({ language, source, args });
            if (result.ok && isDeepStrictEqual(result.value, expected)) passedTests++;
        }
        counts.set(question.questionId, { passedTests, totalTests: coding.testCases.length });
    }
    return gradeSubmission(snapshot, answers, counts);
}

// Pending grades are the durable queue source. Redis only receives an attempt ID.
export const pending = {
    status: { $in: ["submitted", "timed-out"] as const },
    $or: [{ "grade.status": "pending" as const }, { grade: { $exists: false } }]
};

export async function executeAttempt(attemptId: string, run: Sandbox) {
    if (!/^[0-9a-f]{24}$/.test(attemptId)) throw new Error("Invalid attempt ID");
    const attempt = await Attempt.findOne({ _id: attemptId, ...pending });
    if (!attempt) return;
    const publication = await AssessmentPublication.findOne({
        _id: attempt.publicationId, organizationId: attempt.organizationId
    });
    if (!publication) throw new Error("Publication unavailable");
    const grade = await evaluate(publication.snapshot, attempt.answers, run, attempt.languages);
    // Only one worker can finalize this revision, even after a stalled job is retried.
    await Attempt.updateOne({ _id: attemptId, organizationId: attempt.organizationId,
        __v: attempt.__v, ...pending }, { $set: { grade }, $inc: { __v: 1 } }, { runValidators: true });
}
