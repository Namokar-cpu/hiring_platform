const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { createHash } = require("node:crypto");

process.env.MONGO_URL = "mongodb://127.0.0.1/test";
process.env.JWT_SECRET = "local-test-only";
const app = require("../src/app").default;
const { Invitation, User, Membership, Organization, Candidate, Job,
    Assessment, AssessmentPublication, Attempt } = mongoose.models;

test("organization and public invitation routes with database doubles", async t => {
    const server = app.listen(0, "127.0.0.1");
    t.after(() => server.close());
    await new Promise(resolve => server.once("listening", resolve));
    const oid = () => new mongoose.Types.ObjectId();
    const organizationId = oid(), userId = oid(), jobId = oid(), candidateId = oid();
    const assessmentId = oid(), publicationId = oid();
    const path = "/api/organizations/" + organizationId + "/invitations";
    const token = jwt.sign({ userId }, process.env.JWT_SECRET);
    async function call(url, method, body, status, auth = true) {
        const response = await fetch("http://127.0.0.1:" + server.address().port + url, {
            method, headers: { "Content-Type": "application/json",
                ...(auth ? { Authorization: "Bearer " + token } : {}) },
            body: JSON.stringify(body)
        });
        const result = await response.json();
        assert.equal(response.status, status, JSON.stringify(result));
        return result;
    }

    const stub = (model, fn) => t.mock.method(model.collection, "findOne", fn);
    let role = "interviewer", row;
    const candidate = { _id: candidateId, organizationId, jobId, createdBy: userId,
        name: "Test", email: "test@example.org", status: "applied", isActive: true, __v: 0 };
    stub(User, async () => ({ _id: userId, isActive: true }));
    stub(Membership, async () => ({ role }));
    stub(Organization, async () => ({ _id: organizationId }));
    stub(Job, async () => ({ _id: jobId }));
    stub(Candidate, async q => q.status && q.status !== candidate.status ? null : { ...candidate });
    stub(Assessment, async q => q.jobId.equals(jobId) && q._id.equals(assessmentId)
        && q.status === "published" ? { _id: assessmentId, version: 2 } : null);
    const questionId = String(oid()), codingId = String(oid());
    stub(AssessmentPublication, async q => {
        if (q.version) assert.equal(q.version, 2);
        return { _id: publicationId, snapshot: { title: "Java", durationMinutes: 30,
            totalQuestions: 2, sections: [{ questions: [
                { questionId, type: "mcq", marks: 3, mcq: { options: ["A", "B"], correctOptionIndex: 1,
                    explanation: "secret explanation" } },
                { questionId: codingId, type: "coding", marks: 7, coding: { language: "javascript", allowedLanguages: ["javascript","python"], testCases: [
                    { visibility: "hidden", input: "secret input" },
                    { visibility: "public", input: "example", expectedOutput: "42" }
                ] } }
            ] }] } };
    });
    t.mock.method(mongoose.connection, "transaction", async fn => fn(null));
    for (const [model, target] of [[Candidate, () => candidate], [Invitation, () => row]]) {
        t.mock.method(model.collection, "updateOne", async (q, change) => {
            Object.assign(target(), change.$set);
            return { matchedCount: 1, modifiedCount: 1 };
        });
    }
    t.mock.method(Invitation.collection, "insertOne", async doc => {
        row = { ...doc };
        return { insertedId: doc._id };
    });
    stub(Invitation, async q => {
        if (!row || (q.organizationId && !q.organizationId.equals(organizationId))
            || (q.status && q.status !== row.status)
            || (q.tokenHash && q.tokenHash !== row.tokenHash)
            || (q.expiresAt && row.expiresAt <= q.expiresAt.$gt)) return null;
        return { ...row };
    });

    const body = { candidateId, assessmentId };
    await call(path, "POST", body, 401, false);
    await call(path, "POST", body, 403);
    role = "recruiter";
    await call(path, "POST", { ...body, expiresInHours: 0 }, 400);
    await call(path, "POST", { ...body, assessmentId: oid() }, 404);
    const result = await call(path, "POST", body, 201);
    assert.equal(candidate.status, "invited");
    assert.equal(row.tokenHash, createHash("sha256").update(result.token).digest("hex"));
    assert.equal(row.token, undefined);
    assert.equal(result.invitation.tokenHash, undefined);
    assert.equal(result.invitation.publicationId, String(publicationId));
    await call(path, "POST", body, 409);
    const detail = path + "/" + row._id;
    t.mock.method(Invitation.collection, "countDocuments", async () => 1);
    t.mock.method(Invitation.collection, "find", q => {
        assert.ok(q.organizationId.equals(organizationId) && q.candidateId.equals(candidateId));
        return { toArray: async () => [{ ...row }] };
    });
    const page = await call(path + "?candidateId=" + candidateId, "GET", undefined, 200);
    assert.equal(page.pagination.total, 1);
    assert.deepEqual(page.invitations, [result.invitation]);
    const view = await call(detail, "GET", undefined, 200);
    assert.equal(view.invitation.tokenHash, undefined);
    await call(detail.replace(String(organizationId), String(oid())), "GET", undefined, 404);
    const verify = (value, status) => call("/api/invitations/verify", "POST",
        { token: value }, status, false);
    await verify("short", 400);
    await verify("x".repeat(43), 404);
    const preview = await verify(result.token, 200);
    assert.deepEqual(Object.keys(preview.assessment).sort(),
        ["durationMinutes", "expiresAt", "title", "totalQuestions"]);
    candidate.status = "rejected";
    await verify(result.token, 404);
    candidate.status = "invited";
    row.expiresAt = new Date(0);
    await verify(result.token, 404);
    assert.equal((await call(detail, "GET", undefined, 200)).invitation.status, "expired");
    const replacement = await call(path, "POST", body, 201);
    await verify(result.token, 404);
    await verify(replacement.token, 200);
    await call(path + "/" + row._id + "/revoke", "PATCH", {}, 200);
    assert.equal(candidate.status, "applied");
    await verify(replacement.token, 404);

    const original = await call(path, "POST", body, 201);
    const resend = path + "/" + row._id + "/resend";
    await call(resend, "POST", { expiresInHours: 0 }, 400);
    const rotated = await call(resend, "POST", {}, 200);
    await verify(original.token, 404);
    await verify(rotated.token, 200);
    assert.equal(rotated.invitation._id, original.invitation._id);
    let saved;
    stub(Attempt, async query => {
        if (!saved || (query.organizationId && !query.organizationId.equals(organizationId))) return null;
        if (query.status === "active") {
            if (saved.status !== "active" || saved.deadline > query.deadline.$lte) return null;
        } else if (query.status && !query.status.$in.includes(saved.status)) return null;
        if (query._id && !query._id.equals(saved._id)) return null;
        return { ...saved, answers: { ...saved.answers }, languages: { ...saved.languages } };
    });
    t.mock.method(Attempt.collection, "insertOne", async doc => {
        saved = { ...doc, answers: {}, languages: {} };
        return { insertedId: doc._id };
    });
    t.mock.method(Attempt.collection, "updateOne", async (filter, change) => {
        assert.equal(filter.__v, saved.__v);
        for (const [key, value] of Object.entries(change.$set)) {
            if (key.startsWith("answers.")) saved.answers[key.slice(8)] = value;
            else if (key.startsWith("languages.")) (saved.languages ??= {})[key.slice(10)] = value;
            else saved[key] = value;
        }
        saved.__v += change.$inc.__v;
        return { matchedCount: 1, modifiedCount: 1 };
    });
    const attempt = (op, data = {}, status = 200) => call("/api/attempts/" + op,
        op === "answers" ? "PATCH" : "POST", { token: rotated.token, ...data }, status, false);
    await attempt("start", { token: original.token }, 404);
    await attempt("resume", {}, 404);
    const start = (await attempt("start")).attempt;
    assert.equal(candidate.status, "assessment-in-progress");
    assert.equal(row.status, "accepted");
    assert.doesNotMatch(JSON.stringify(start), /secret|correctOptionIndex/);
    assert.match(JSON.stringify(start), /example/);
    assert.equal((await attempt("start")).attempt.deadline, start.deadline);
    await verify(rotated.token, 404);
    await call(resend, "POST", {}, 409);
    const answer = { questionId, answer: 1, revision: start.revision };
    await attempt("answers", { ...answer, answer: 2 }, 400);
    await attempt("answers", { ...answer, questionId: oid() }, 400);
    const update = (await attempt("answers", answer)).attempt;
    await attempt("answers", answer, 409);
    await attempt("answers", { questionId: codingId, answer: "return 42", language: "java", revision: update.revision }, 400);
    await attempt("answers", { questionId: codingId, answer: "return 42", language: "python", revision: update.revision });
    const resumed = (await attempt("resume")).attempt;
    assert.equal(resumed.languages[codingId], "python");
    assert.deepEqual(resumed.answers, { [questionId]: 1, [codingId]: "return 42" });
    const collection = "/api/organizations/" + organizationId + "/submissions";
    const review = collection + "/" + start.attemptId;
    await call(review, "GET", undefined, 404);
    const submitted = (await attempt("submit")).attempt;
    assert.equal(submitted.grade, undefined);
    assert.equal(saved.grade.earnedMarks, 3);
    await call(review, "GET", undefined, 401, false);
    role = "interviewer";
    await call(review, "GET", undefined, 403);
    role = "recruiter";
    await call(review.replace(String(organizationId), String(oid())), "GET", undefined, 404);
    const report = (await call(review, "GET", undefined, 200)).submission;
    assert.deepEqual(report.grade, { status: "pending", earnedMarks: 3, totalMarks: 10,
        pendingMarks: 7, percentage: null });
    assert.equal(report.questions[1].answer, "return 42");
    assert.deepEqual(report.sections[0].counts, { correct: 1, incorrect: 0, unanswered: 0, pending: 1 });
    assert.equal(report.sections[0].pendingMarks, 7);
    assert.doesNotMatch(JSON.stringify(report), /correctOptionIndex|secret/);
    delete saved.grade;
    assert.deepEqual((await call(review, "GET", undefined, 200)).submission, report);
    t.mock.method(Attempt.collection, "countDocuments", async () => 1);
    t.mock.method(Attempt.collection, "find", (query, options) => {
        assert.ok(query.organizationId.equals(organizationId));
        assert.ok(query.candidateId.equals(candidateId));
        assert.deepEqual(query.status.$in, ["submitted", "timed-out"]);
        assert.equal(options.projection.answers, undefined);
        assert.equal(options.projection["grade.status"], 1);
        return { toArray: async () => [{ _id: saved._id }] };
    });
    const list = await call(collection + "?candidateId=" + candidateId, "GET", undefined, 200);
    assert.equal(list.submissions[0]._id, start.attemptId);
    await call(collection + "?page=0", "GET", undefined, 400);
    assert.equal(submitted.status, "submitted");
    assert.equal(candidate.status, "assessment-completed");
    assert.deepEqual((await attempt("submit")).attempt, submitted);
    await attempt("answers", { ...answer, revision: resumed.revision }, 409);
    saved.status = "active";
    saved.deadline = new Date(0);
    candidate.status = "assessment-in-progress";
    await attempt("answers", { ...answer, answer: 0, revision: saved.__v }, 409);
    assert.equal(saved.answers[questionId], 1);
    assert.equal(saved.grade.earnedMarks, 3);
    assert.equal(saved.status, "timed-out");

    // A disconnected candidate makes no further HTTP requests.
    const { closeOverdueAttempts } = require("../src/modules/attempts/attempt.service");
    saved.status = "active";
    delete saved.grade;
    delete saved.submittedAt;
    candidate.status = "assessment-in-progress";
    t.mock.method(Attempt, "find", query => {
        assert.equal(query.status, "active");
        assert.ok(query.deadline.$lte >= saved.deadline);
        return {
            select() { return this; },
            sort() { return this; },
            lean() { return this; },
            async *cursor() { yield { _id: saved._id }; }
        };
    });
    await closeOverdueAttempts();
    assert.equal(saved.status, "timed-out");
    assert.equal(saved.submittedAt.getTime(), saved.deadline.getTime());
    assert.equal(saved.grade.earnedMarks, 3);
    assert.equal(candidate.status, "assessment-completed");
});

