export const CANDIDATE_STATUSES = [
    "applied",
    "invited",
    "assessment-in-progress",
    "assessment-completed",
    "shortlisted",
    "interview",
    "hired",
    "rejected",
    "withdrawn"
] as const;

export type CandidateStatus =
    typeof CANDIDATE_STATUSES[number];


export interface CreateCandidateInput {
    jobId: string;
    name: string;
    email: string;
    phone?: string;
    location?: string;
    experienceYears?: number;
    currentCompany?: string;
    skills?: string[];
    resumeUrl?: string;
    linkedinUrl?: string;
    githubUrl?: string;
}


export type UpdateCandidateInput = Partial<
    Omit<CreateCandidateInput, "jobId">
>;


export interface UpdateCandidateStatusInput {
    status: CandidateStatus;
}


export interface CandidateFilters {
    jobId?: string;
    status?: CandidateStatus;
    search?: string;
    page: number;
    limit: number;
}