import mongoose from "mongoose";
import { entryPoint, type CodingLanguage } from "../questions/question.types";
import { Assessment } from "../assessments/assessment.model";
import { AssessmentPublication } from "../assessments/publication.model";
import type { AssessmentSnapshotData } from "../assessments/publication.types";
import { Candidate } from "../candidates/candidate.model";
import { Organization } from "../organizations/organization.model";
import { Job } from "../jobs/job.model";
import { Invitation } from "../invitations/invitation.model";
import { digest } from "../invitations/invitation.service";
import { gradeSubmission } from "../submissions/grading";
import { Attempt } from "./attempt.model";

export class AttemptError extends Error {
    constructor(public statusCode: number, message: string) {
        super(message);
    }
}

type Action = { kind: "start" | "resume" | "submit" }
    | { kind: "save"; questionId: string; answer: number | string; revision: number; language?: CodingLanguage };

function questions(snapshot: AssessmentSnapshotData) {
    return snapshot.sections.map(({ sectionId, title, type, order, questions }) => ({
        sectionId, title, type, order,
        questions: questions.map(q => ({
            questionId: q.questionId, title: q.title, statement: q.statement,
            type: q.type, marks: q.marks, options: q.mcq?.options,
            coding: q.coding && {
                inputFormat: q.coding.inputFormat, outputFormat: q.coding.outputFormat,
                constraints: q.coding.constraints, language: q.coding.language,
                starterCode: q.coding.starterCode,
                entryPoint: entryPoint(q.coding.language),
                allowedLanguages: q.coding.allowedLanguages ?? [q.coding.language],
                examples: q.coding.testCases.filter(test => test.visibility === "public")
                    .map(({ input, expectedOutput }) => ({ input, expectedOutput }))
            }
        }))
    }));
}

export function checkAnswer(snapshot: AssessmentSnapshotData, questionId: string, answer: number | string,
    language?: CodingLanguage) {
    const question = snapshot.sections.flatMap(section => section.questions)
        .find(q => q.questionId === questionId);
    if (!question) throw new AttemptError(400, "Unknown question");
    if (question.type === "mcq") {
        if (language) throw new AttemptError(400, "MCQs do not accept a language");
        if (typeof answer !== "number" || !Number.isInteger(answer) || answer < 0
            || answer >= (question.mcq?.options.length ?? 0)) {
            throw new AttemptError(400, "Invalid option");
        }
    } else {
        if (typeof answer !== "string" || !question.coding) throw new AttemptError(400, "Expected source code");
        const selected = language ?? question.coding.language;
        if (!(question.coding.allowedLanguages ?? [question.coding.language]).includes(selected)) {
            throw new AttemptError(400, "Language unavailable for this question");
        }
        return selected;
    }
}

function finalize(attempt: InstanceType<typeof Attempt>, snapshot: AssessmentSnapshotData, now: Date) {
    const expired = attempt.deadline <= now;
    attempt.status = expired ? "timed-out" : "submitted";
    attempt.submittedAt = expired ? attempt.deadline : now;
    attempt.set("grade", gradeSubmission(snapshot, attempt.answers));
}

// Recheck inside each transaction in case another server or request closed it first.
export async function closeOverdueAttempts() {
    const now = new Date();
    const due = { status: "active", deadline: { $lte: now } } as const;
    const cursor = Attempt.find(due).select("_id").sort({ deadline: 1, _id: 1 })
        .lean().cursor({ batchSize: 50 });
    for await (const { _id } of cursor) {
        try {
            await mongoose.connection.transaction(async session => {
                const attempt = await Attempt.findOne({ _id, ...due }).session(session);
                if (!attempt) return;
                const { organizationId, candidateId, publicationId } = attempt;
                const publication = await AssessmentPublication.findOne({
                    _id: publicationId, organizationId
                }).session(session);
                if (!publication) throw new Error("Publication unavailable");
                finalize(attempt, publication.snapshot, now);
                await attempt.save({ session });
                // Preserve any later recruiter decision, including withdrawal.
                await Candidate.updateOne({
                    _id: candidateId, organizationId, isActive: true, status: "assessment-in-progress"
                }, {
                    $set: { status: "assessment-completed", statusUpdatedAt: now },
                    $inc: { __v: 1 }
                }, { session });
            });
        } catch (error) {
            console.error("Attempt timeout failed", _id, error instanceof Error ? error.name : "unknown");
        }
    }
}

export async function runAttempt(token: string, action: Action) {
    return mongoose.connection.transaction(async session => {
        const unavailable = new AttemptError(404, "Assessment unavailable");
        const invite = await Invitation.findOne({ tokenHash: digest(token) }).session(session);
        if (!invite || !["pending", "accepted"].includes(invite.status)) throw unavailable;
        const { organizationId, jobId, assessmentId, candidateId, publicationId } = invite;
        const scope = { organizationId, jobId };
        if (!await Organization.exists({ _id: organizationId, isActive: true }).session(session)) throw unavailable;
        if (!await Job.exists({ _id: jobId, organizationId,
            status: { $in: ["draft", "published"] } }).session(session)) throw unavailable;
        if (!await Assessment.exists({ ...scope, _id: assessmentId, status: "published" }).session(session)) {
            throw unavailable;
        }
        const publication = await AssessmentPublication.findOne({
            ...scope, _id: publicationId, assessmentId
        }).session(session);
        if (!publication) throw unavailable;
        const { snapshot } = publication;
        const candidate = await Candidate.findOne({
            ...scope, _id: candidateId, isActive: true
        }).session(session);
        if (!candidate) throw unavailable;
        const identity = { invitationId: invite._id, organizationId, candidateId, publicationId };
        let attempt = await Attempt.findOne(identity).session(session);
        const now = new Date();
        if (invite.status === "pending") {
            if (action.kind !== "start" || invite.expiresAt <= now || candidate.status !== "invited" || attempt) {
                throw unavailable;
            }
            invite.status = "accepted";
            invite.acceptedAt = now;
            await invite.save({ session });
            candidate.status = "assessment-in-progress";
            candidate.statusUpdatedAt = now;
            await candidate.save({ session });
            attempt = new Attempt({ ...identity, startedAt: now,
                deadline: new Date(now.getTime() + snapshot.durationMinutes * 60000) });
            await attempt.save({ session });
        }
        if (!attempt) throw unavailable;
        if (attempt.status !== "active") {
            if (action.kind !== "submit") throw new AttemptError(409, "Attempt closed");
            return { attemptId: attempt._id, status: attempt.status, submittedAt: attempt.submittedAt };
        }
        if (candidate.status !== "assessment-in-progress") throw unavailable;
        const timedOut = attempt.deadline <= now;
        if (timedOut || action.kind === "submit") {
            finalize(attempt, snapshot, now);
            await attempt.save({ session });
            candidate.status = "assessment-completed";
            candidate.statusUpdatedAt = now;
            await candidate.save({ session });
            return { attemptId: attempt._id, status: attempt.status, submittedAt: attempt.submittedAt };
        }
        if (action.kind === "save") {
            if (action.revision !== attempt.__v) throw new AttemptError(409, "Resume to get latest answers");
            const selected = checkAnswer(snapshot, action.questionId, action.answer,
                action.language ?? attempt.languages.get(action.questionId) as CodingLanguage | undefined);
            if (selected) attempt.languages.set(action.questionId, selected);
            attempt.answers.set(action.questionId, action.answer);
            await attempt.save({ session });
        }
        const state = { attemptId: attempt._id, status: attempt.status, revision: attempt.__v,
            deadline: attempt.deadline, remainingSeconds: Math.max(0,
                Math.ceil((attempt.deadline.getTime() - Date.now()) / 1000)) };
        if (action.kind === "save") return state;
        return { ...state, title: snapshot.title, instructions: snapshot.instructions,
            sections: questions(snapshot), answers: Object.fromEntries(attempt.answers),
            languages: Object.fromEntries(attempt.languages) };
    });
}
