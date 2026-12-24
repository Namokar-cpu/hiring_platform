export type QuestionType =
    | "mcq"
    | "coding";

export type QuestionDifficulty =
    | "beginner"
    | "intermediate"
    | "advanced";

export type QuestionStatus =
    | "active"
    | "archived";

export const codingLanguages = ["javascript", "typescript", "python", "java", "c", "cpp"] as const;
export type CodingLanguage = typeof codingLanguages[number];

export function isCodingLanguage(value: string): value is CodingLanguage {
    return codingLanguages.some(language => language === value);
}

export function entryPoint(language: CodingLanguage) {
    if (language === "java") return "Main.main";
    if (language === "c" || language === "cpp") return "main";
    return "solve";
}

export interface MCQInput {
    options: string[];
    correctOptionIndex: number;
    explanation?: string;
}

export interface CodingInput {
    inputFormat: string;
    outputFormat: string;
    constraints?: string[];
    language: CodingLanguage;
    allowedLanguages?: CodingLanguage[];
    starterCode?: string;
}

export interface BaseQuestionInput {
    title: string;
    statement: string;
    difficulty: QuestionDifficulty;
    skills: string[];
    marks: number;
}

export interface CreateMCQInput
    extends BaseQuestionInput {

    type: "mcq";
    mcq: MCQInput;
}

export interface CreateCodingInput
    extends BaseQuestionInput {

    type: "coding";
    coding: CodingInput;
}

export type CreateQuestionInput =
    | CreateMCQInput
    | CreateCodingInput;

export type UpdateQuestionInput =
    CreateQuestionInput;

export interface QuestionFilters {
    type?: QuestionType;
    difficulty?: QuestionDifficulty;
    status?: QuestionStatus;
    skill?: string;
    page: number;
    limit: number;
}
