export type MemberRole =
    | "recruiter"
    | "interviewer";

export interface AddMemberInput {
    email: string;
    role: MemberRole;
}

export interface UpdateMemberInput {
    role: MemberRole;
}