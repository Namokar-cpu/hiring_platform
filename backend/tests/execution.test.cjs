const test = require("node:test");
const assert = require("node:assert/strict");
const { Types } = require("mongoose");
const { Attempt } = require("../src/modules/attempts/attempt.model");
const { AssessmentPublication } = require("../src/modules/assessments/publication.model");
const { evaluate, executeAttempt } = require("../../execution-worker/src/workers/execution.worker");
const { runContainer } = require("../../execution-worker/src/sandbox/docker");

const snapshot = { sections: [{ questions: [
    { questionId: "a", type: "mcq", marks: 2, mcq: { correctOptionIndex: 0 } },
    { questionId: "b", type: "coding", marks: 8, coding: {
        language: "typescript", testCases: [
            { visibility: "public", input: "[1]", expectedOutput: "2" },
            { visibility: "hidden", input: "[4]", expectedOutput: "5" }
        ]
    } }
] }] };
const answers = new Map([["a", 0], ["b", "function solve(n: number) {return n+1}"]]);

test("all cases must pass and only source, language and current arguments reach the sandbox", async () => {
    const grade = await evaluate(snapshot, answers, async program => {
        assert.deepEqual(Object.keys(program).sort(), ["args", "language", "source"]);
        return { ok: true, value: 2 };
    });
    assert.equal(grade.percentage, 20);
    assert.equal(grade.results[1].passedTests, 1);
    assert.equal(grade.results[1].totalTests, 2);
    const failed = await evaluate(snapshot, answers, async () => ({ ok: false }));
    assert.equal(failed.results[1].passedTests, 0);
    assert.equal(failed.pendingMarks, 0);
});

test("outage keeps grade pending, retry commits once, duplicate job is harmless", async t => {
    const oid = () => new Types.ObjectId();
    const row = { _id: oid(), organizationId: oid(), candidateId: oid(), invitationId: oid(),
        publicationId: oid(), status: "timed-out", answers: Object.fromEntries(answers), __v: 4 };
    let writes = 0;
    t.mock.method(Attempt.collection, "findOne", async query => {
        assert.ok(query.status.$in.includes(row.status));
        assert.equal(query.$or[0]["grade.status"], "pending");
        return writes ? null : row;
    });
    t.mock.method(AssessmentPublication.collection, "findOne", async query => {
        assert.ok(query.organizationId.equals(row.organizationId));
        assert.ok(query._id.equals(row.publicationId));
        return { _id: row.publicationId, snapshot };
    });
    t.mock.method(Attempt.collection, "updateOne", async (filter, update) => {
        assert.equal(filter.__v, row.__v);
        assert.equal(update.$set.grade.percentage, 100);
        assert.equal(update.$set.grade.results[1].passedTests, 2);
        assert.equal(update.$set.grade.status, "graded");
        assert.equal(update.$inc.__v, 1);
        writes++;
        return { matchedCount: 1, modifiedCount: 1 };
    });
    const id = String(row._id);
    const outage = async () => { throw new Error("offline"); };
    await assert.rejects(executeAttempt(id, outage), /offline/);
    assert.equal(writes, 0);
    await executeAttempt(id, async ({ args }) => ({ ok: true, value: args[0] + 1 }));
    await executeAttempt(id, outage);
    assert.equal(writes, 1);
});

test("Docker runs TypeScript and terminates looping JavaScript", {
    skip: process.env.TEST_DOCKER !== "1"
}, async () => {
    const grade = await evaluate(snapshot, answers, runContainer);
    assert.equal(grade.percentage, 100);
    assert.equal((await runContainer({ language: "javascript", source: "function solve(){while(true){}}",
        args: [] })).ok, false);
});
