export type AssessmentDifficulty =
    | "beginner"
    | "intermediate"
    | "advanced";

export type AssessmentStatus =
    | "draft"
    | "published"
    | "archived";

export type AssessmentSource =
    | "manual"
    | "question-bank"
    | "ai-generated";

export type SectionType =
    | "mcq"
    | "coding";

export interface AssessmentSectionInput {
    title: string;
    type: SectionType;
    order: number;
}

export interface CreateAssessmentInput {
    jobId: string;
    title: string;
    description?: string;
    instructions?: string;
    durationMinutes: number;
    difficulty: AssessmentDifficulty;
    skills: string[];
    sections?: AssessmentSectionInput[];
}

export type UpdateAssessmentInput = Partial<
    Omit<CreateAssessmentInput, "jobId" | "sections">
>;

export interface AssessmentFilters {
    jobId?: string;
    status?: AssessmentStatus;
    page: number;
    limit: number;
}