export type Scope = { organizationId: string; interviewerId?: string };
export type Timing = { startsAt: Date; endsAt: Date; slots: Date[] };
export type Booking = Timing & {
    organizationId: string;
    jobId: string;
    candidateId: string;
    interviewerId: string;
    createdBy: string;
    roomKeyHash: string;
    status: "scheduled";
};
export type InterviewRow = Omit<Booking, "roomKeyHash" | "status"> & {
    _id: string;
    revision: number;
    status: "scheduled" | "cancelled" | "completed";
};

export type Change =
    | { status: "cancelled"; cancelledAt: Date; roomKeyHash: null }
    | { status: "completed"; completedAt: Date; roomKeyHash: null }
    | { roomKeyHash: string; timing?: Timing };

// Implement these queries in your MongoDB adapter. Normalize ObjectIds to strings.
// Never expose the stored hash in returned rows.
export interface InterviewStore {
    activeRole(org: string, user: string): Promise<string | null>;
    // Scope candidate, job and membership to org. Return null for missing records.
    participants(org: string, candidate: string, interviewer: string): Promise<{
        orgActive: boolean;
        candidateActive: boolean;
        candidateStatus: string;
        jobId: string;
        jobStatus: string;
        interviewerActive: boolean;
        interviewerRole: string;
    } | null>;
    insert(data: Booking): Promise<InterviewRow>;
    list(scope: Scope, skip: number, limit: number): Promise<InterviewRow[]>;
    get(scope: Scope, id: string): Promise<InterviewRow | null>;
    byHash(hash: string): Promise<InterviewRow | null>;
    // Atomic filter by _id, organizationId, scheduled and __v = revision.
    // Increment __v, flatten timing fields and $unset a cleared hash. Return null on conflict.
    change(org: string, id: string, revision: number, changes: Change): Promise<InterviewRow | null>;
}