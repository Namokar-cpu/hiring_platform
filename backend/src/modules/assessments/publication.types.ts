import type { CodingLanguage } from "../questions/question.types";

export interface SnapshotTestCase {
    input: string;
    expectedOutput: string;
    visibility: "public" | "hidden";
    order: number;
    explanation: string;
}

export interface SnapshotMCQ {
    options: string[];
    correctOptionIndex: number;
    explanation: string;
}

export interface SnapshotCoding {
    inputFormat: string;
    outputFormat: string;
    constraints: string[];
    language: CodingLanguage;
    allowedLanguages?: CodingLanguage[];
    starterCode: string;
    testCases: SnapshotTestCase[];
}

export interface SnapshotQuestion {
    questionId: string;
    title: string;
    statement: string;
    type: "mcq" | "coding";
    difficulty: string;
    skills: string[];
    marks: number;
    mcq?: SnapshotMCQ;
    coding?: SnapshotCoding;
}

export interface SnapshotSection {
    sectionId: string;
    title: string;
    type: "mcq" | "coding";
    order: number;
    questions: SnapshotQuestion[];
}

export interface AssessmentSnapshotData {
    title: string;
    description: string;
    instructions: string;
    durationMinutes: number;
    difficulty: string;
    skills: string[];
    totalMarks: number;
    totalQuestions: number;
    sections: SnapshotSection[];
}
