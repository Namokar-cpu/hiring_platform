import { Router, type Request } from "express";
import { z } from "zod";
import { authorizeOrganization } from "../../middleware/organization.middleware";
import { AssessmentPublication } from "../assessments/publication.model";
import { Attempt } from "../attempts/attempt.model";
import { gradeSubmission, sectionScores } from "./grading";

const router = Router({ mergeParams: true });
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const filters = z.strictObject({
    candidateId: id.optional(),
    publicationId: id.optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20)
});

router.use(authorizeOrganization("owner", "recruiter"));
router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

function closedAttempts(req: Request) {
    return { organizationId: id.parse(req.params.organizationId), status: { $in: ["submitted", "timed-out"] as const } };
}

router.get("/", async (req: Request, res) => {
    const parsed = filters.safeParse(req.query);
    if (!parsed.success) {
        res.status(400).json({ success: false, message: "Invalid submission filters" });
        return;
    }
    const { page, limit, ...ids } = parsed.data;
    const query = { ...closedAttempts(req), ...ids };
    const [submissions, total] = await Promise.all([
        Attempt.find(query).select("candidateId publicationId status startedAt submittedAt " +
            "grade.status grade.earnedMarks grade.totalMarks grade.pendingMarks grade.percentage")
            .sort({ submittedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        Attempt.countDocuments(query)
    ]);
    res.json({ success: true, submissions, pagination: { page, limit, total } });
});

router.get("/:attemptId", async (req: Request, res) => {
    const attemptId = id.safeParse(req.params.attemptId);
    if (!attemptId.success) {
        res.status(400).json({ success: false, message: "Invalid attempt ID" });
        return;
    }
    const attempt = await Attempt.findOne({ ...closedAttempts(req), _id: attemptId.data });
    if (!attempt) {
        res.status(404).json({ success: false, message: "Submission not found" });
        return;
    }
    const publication = await AssessmentPublication.findOne({
        _id: attempt.publicationId, organizationId: attempt.organizationId
    });
    if (!publication) {
        res.status(409).json({ success: false, message: "Published assessment unavailable" });
        return;
    }
    const { snapshot, version, assessmentId } = publication;
    // Phase 14 attempts were closed before stored grades existed.
    const grade = attempt.grade ?? gradeSubmission(snapshot, attempt.answers);
    const { status, earnedMarks, totalMarks, pendingMarks, percentage } = grade;
    const results = new Map(grade.results.map(result => [result.questionId, result] as const));
    const questions = snapshot.sections.flatMap(section => section.questions.map(question => {
        const { questionId, type, title, statement, marks, mcq } = question;
        const result = results.get(questionId);
        return {
            questionId, type, title, statement, marks, options: mcq?.options,
            answer: attempt.answers.get(questionId) ?? null,
            language: attempt.languages.get(questionId) ?? question.coding?.language,
            outcome: result?.outcome, earnedMarks: result?.earnedMarks,
            passedTests: result && "passedTests" in result ? result.passedTests : undefined,
            totalTests: result && "totalTests" in result ? result.totalTests : undefined
        };
    }));
    res.json({ success: true, submission: {
        _id: attempt._id, candidateId: attempt.candidateId, publicationId: attempt.publicationId,
        assessmentId, version, title: snapshot.title, status: attempt.status,
        startedAt: attempt.startedAt, submittedAt: attempt.submittedAt,
        grade: { status, earnedMarks, totalMarks, pendingMarks, percentage },
        sections: sectionScores(snapshot, results), questions
    } });
});

export default router;
