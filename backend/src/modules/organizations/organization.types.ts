export interface CreateOrganizationInput {
    name: string;
    description?: string;
    website?: string;
    industry?: string;
    logo?: string;
}

export interface UpdateOrganizationInput {
    name?: string;
    description?: string;
    website?: string;
    industry?: string;
    logo?: string;
}

export type OrganizationRole =
    | "owner"
    | "recruiter"
    | "interviewer";