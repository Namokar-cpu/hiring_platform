const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const { issue, verify, revoke } = require("../src/modules/invitations/invitation.service");
const { runAttempt } = require("../src/modules/attempts/attempt.service");

const uri = process.env.TEST_MONGO_URL;
test("MongoDB transactions for invitation rotation, concurrent start and submission", {
    skip: uri ? false : "Requires TEST_MONGO_URL with transaction support"
}, async t => {
    const dbName = "skillproof_test_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
    t.after(async () => {
        try {
            if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
        } finally {
            await mongoose.disconnect();
        }
    });
    const { Organization, Candidate, Job, Assessment, AssessmentPublication, Invitation, Attempt } = mongoose.models;
    await Promise.all([Invitation.init(), Attempt.init(), Candidate.init()]);
    const oid = () => new mongoose.Types.ObjectId();
    const organizationId = oid(), jobId = oid(), candidateId = oid(), assessmentId = oid();
    const user = oid(), questionId = String(oid());
    const scope = { organizationId, jobId };
    await Organization.collection.insertOne({ _id: organizationId, isActive: true });
    await Job.collection.insertOne({ _id: jobId, organizationId, status: "published" });
    await Candidate.create({ ...scope, _id: candidateId, createdBy: user, name: "Test Candidate",
        email: "candidate@example.org" });
    await Assessment.collection.insertOne({ ...scope, _id: assessmentId, version: 1, status: "published" });
    await AssessmentPublication.create({ ...scope, assessmentId, version: 1, publishedBy: user,
        publishedAt: new Date(), snapshot: { title: "Test", durationMinutes: 5, totalQuestions: 1,
            sections: [{ questions: [{ questionId, type: "mcq", marks: 5,
                mcq: { options: ["A", "B"], correctOptionIndex: 0 } }] }] } });
    const create = input => issue(String(organizationId), String(user), { expiresInHours: 1, ...input });
    const body = { candidateId: String(candidateId), assessmentId: String(assessmentId) };
    const first = await create(body);
    await assert.rejects(create(body), { statusCode: 409 });
    const rotated = await create({ invitationId: String(first.invitation._id) });
    await assert.rejects(verify(first.token), { statusCode: 404 });
    await revoke(String(organizationId), String(first.invitation._id), String(user));
    await assert.rejects(verify(rotated.token), { statusCode: 404 });
    const { token } = await create(body);
    const start = () => runAttempt(token, { kind: "start" });
    const [a, b] = await Promise.all([start(), start()]);
    assert.equal(String(a.attemptId), String(b.attemptId));
    assert.equal(await Attempt.countDocuments(), 1);
    await runAttempt(token, { kind: "save", revision: a.revision, questionId, answer: 0 });
    const resumed = await runAttempt(token, { kind: "resume" });
    assert.equal(resumed.answers[questionId], 0);
    await runAttempt(token, { kind: "submit" });
    assert.equal((await Attempt.findById(a.attemptId)).grade.percentage, 100);
    assert.equal((await Candidate.findById(candidateId)).status, "assessment-completed");
});
