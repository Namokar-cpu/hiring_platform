const test = require("node:test");
const assert = require("node:assert/strict");
const { gradeSubmission, sectionScores } = require("../src/modules/submissions/grading");

test("weighted MCQ grading handles option zero, wrong answers and skipped questions", () => {
    const mcq = (questionId, marks) => ({ questionId, type: "mcq", marks, mcq: { correctOptionIndex: 0 } });
    const snapshot = { sections: [
        { questions: [mcq("a", 2), mcq("b", 1)] },
        { questions: [mcq("c", 1), { questionId: "d", marks: 2, type: "coding" }] }
    ] };
    const grade = gradeSubmission(snapshot, new Map([["a", 0], ["b", 1], ["d", "  "], ["extra", 0]]));
    assert.equal(grade.status, "graded");
    assert.equal(grade.percentage, 33.33);
    assert.equal(grade.earnedMarks, 2);
    assert.equal(grade.totalMarks, 6);
    assert.deepEqual(grade.results.map(item => item.outcome),
        ["correct", "incorrect", "unanswered", "unanswered"]);
    assert.equal(gradeSubmission(snapshot, new Map()).percentage, 0);
    const sections = sectionScores(snapshot, new Map(grade.results.map(r => [r.questionId, r])));
    assert.deepEqual(sections.map(s => [s.earnedMarks, s.totalMarks, s.counts.unanswered]),
        [[2, 3, 0], [0, 3, 2]]);
});

test("coding marks require a valid count covering all published tests", () => {
    const snapshot = { sections: [{ questions: [
        { questionId: "q", type: "coding", marks: 7, coding: { testCases: [{}, {}] } }
    ] }] };
    const score = (passedTests, totalTests) => gradeSubmission(snapshot, new Map([["q", "code"]]),
        new Map([["q", { passedTests, totalTests }]]));
    for (const counts of [[1, 1], [0, 0], [3, 3], [3, 2], [-1, 2], [0.5, 2]]) {
        const grade = score(...counts);
        assert.equal(grade.percentage, null);
        assert.equal(grade.pendingMarks, 7);
        assert.equal(grade.earnedMarks, 0);
    }
    assert.equal(score(1, 2).percentage, 0);
    assert.equal(score(2, 2).percentage, 100);
});
