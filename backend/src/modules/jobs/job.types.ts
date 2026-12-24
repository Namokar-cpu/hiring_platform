export type EmploymentType =
    | "full-time"
    | "part-time"
    | "internship"
    | "contract";

export type WorkMode =
    | "remote"
    | "onsite"
    | "hybrid";

export type ExperienceLevel =
    | "fresher"
    | "junior"
    | "mid-level"
    | "senior"
    | "lead";

export type JobStatus =
    | "draft"
    | "published"
    | "closed"
    | "archived";

export interface CreateJobInput {
    title: string;
    description: string;
    department?: string;
    location?: string;
    employmentType: EmploymentType;
    workMode: WorkMode;
    requiredSkills: string[];
    preferredSkills?: string[];
    experienceLevel: ExperienceLevel;
    minExperience?: number;
    openings?: number;
}

export type UpdateJobInput =
    Partial<CreateJobInput>;

export interface JobFilters {
    status?: JobStatus;
    page: number;
    limit: number;
}