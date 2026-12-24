import { SectionType } from "./assessment.types";

export interface CreateSectionInput {
    title: string;
    type: SectionType;
    order: number;
}

export interface UpdateSectionInput {
    title?: string;
    order?: number;
}

export interface AssignQuestionsInput {
    questionIds: string[];
}

export interface ReorderQuestionsInput {
    questionIds: string[];
}