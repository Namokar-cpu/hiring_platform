import { verifyUserClaims } from "../../middleware/verifyUserToken";
import { canEnter, digest, eligibleJob } from "./interview.logic";
import type { InterviewStore } from "./interview.store";
import type { Inputs, Participant, Outputs } from "./room.events";

export class RoomError extends Error {
    constructor(readonly code: Outputs["room:error"]["code"]) { super(code); }
}

export type RoomInterviews = Pick<InterviewStore, "get" | "byHash" | "participants" | "change">;

export async function authorize(db: RoomInterviews, secret: string,
    input: Inputs["room:join"], clock: () => number) {
    const organizationId = input.organizationId.toLowerCase();
    const interviewId = input.interviewId.toLowerCase();
    const denied = new RoomError("DENIED");
    let proof: { userId: string; expiresAt: number } | { hash: string };
    if ("jwt" in input) {
        try {
            const claims = verifyUserClaims(input.jwt, secret, clock());
            if (!claims) throw denied;
            proof = claims;
        } catch { throw denied; }
    } else {
        proof = { hash: digest(input.accessToken) };
    }
    const recheck = checkAccess.bind(null, db, organizationId, interviewId, proof, clock);
    return { ...await recheck(), recheck };
}

async function checkAccess(db: RoomInterviews, organizationId: string, interviewId: string,
    proof: { userId: string; expiresAt: number } | { hash: string }, clock: () => number) {
    const denied = new RoomError("DENIED");
    const userId = "userId" in proof ? proof.userId : undefined;
    const row = "hash" in proof
        ? await db.byHash(proof.hash)
        : await db.get({ organizationId, interviewerId: proof.userId }, interviewId);
    if (!row || row._id !== interviewId || row.organizationId !== organizationId ||
        row.status !== "scheduled" || (userId && row.interviewerId !== userId)) throw denied;

    // Phase 17 checks active user, assigned interviewer membership and scoped candidate/job.
    const participants = await db.participants(organizationId, row.candidateId, row.interviewerId);
    const now = clock();
    if (("expiresAt" in proof && now >= proof.expiresAt) ||
        !eligibleJob(participants, row.jobId) || !canEnter(row.startsAt, row.endsAt, now)) throw denied;
    const self: Participant = userId ? { role: "interviewer", id: userId }
        : { role: "candidate", id: row.candidateId };
    const expiresAt = Math.min(row.endsAt.getTime(), "expiresAt" in proof ? proof.expiresAt : Infinity);
    return { row, self, remainingMs: expiresAt - now };
}
