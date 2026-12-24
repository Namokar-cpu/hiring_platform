import type { AssessmentSnapshotData } from "../assessments/publication.types";

export interface CaseCounts {
    passedTests: number;
    totalTests: number;
}

export function gradeSubmission(snapshot: AssessmentSnapshotData, answers: ReadonlyMap<string, unknown>,
    executions: ReadonlyMap<string, CaseCounts> = new Map()) {
    let earnedMarks = 0;
    let totalMarks = 0;
    let pendingMarks = 0;
    const results = snapshot.sections.flatMap(section => section.questions.map(question => {
        const { questionId, marks, type } = question;
        const answer = answers.get(questionId);
        totalMarks += marks;
        if (answer == null || (typeof answer === "string" && !answer.trim())) {
            return { questionId, outcome: "unanswered", earnedMarks: 0 };
        }
        if (type === "coding") {
            const counts = executions.get(questionId);
            // Incomplete execution reports cannot establish a final score.
            if (counts && counts.totalTests > 0 &&
                counts.totalTests === question.coding?.testCases.length &&
                Number.isInteger(counts.passedTests) &&
                counts.passedTests >= 0 && counts.passedTests <= counts.totalTests) {
                const passed = counts.passedTests === counts.totalTests;
                if (passed) earnedMarks += marks;
                return { questionId, outcome: passed ? "correct" : "incorrect",
                    earnedMarks: passed ? marks : 0,
                    passedTests: counts.passedTests, totalTests: counts.totalTests };
            }
            pendingMarks += marks;
            return { questionId, outcome: "pending", earnedMarks: null };
        }
        const correct = answer === question.mcq?.correctOptionIndex;
        if (correct) earnedMarks += marks;
        return { questionId, outcome: correct ? "correct" : "incorrect", earnedMarks: correct ? marks : 0 };
    }));
    return {
        status: pendingMarks ? "pending" : "graded",
        earnedMarks, totalMarks, pendingMarks,
        percentage: pendingMarks || !totalMarks ? null : Math.round(earnedMarks * 10000 / totalMarks) / 100,
        results
    };
}

export function sectionScores(snapshot: AssessmentSnapshotData, results: ReadonlyMap<string, {
    outcome: string;
    earnedMarks?: number | null;
}>) {
    return snapshot.sections.map(({ sectionId, title, questions }) => {
        let totalMarks = 0, earnedMarks = 0, pendingMarks = 0;
        const counts = { correct: 0, incorrect: 0, unanswered: 0, pending: 0 };
        for (const { questionId, marks } of questions) {
            totalMarks += marks;
            const result = results.get(questionId);
            const outcome = result?.outcome;
            if (outcome === "correct" || outcome === "incorrect" || outcome === "unanswered") {
                counts[outcome]++;
                earnedMarks += result?.earnedMarks ?? 0;
            } else {
                counts.pending++;
                pendingMarks += marks;
            }
        }
        return { sectionId, title, totalMarks, earnedMarks, pendingMarks, counts };
    });
}
