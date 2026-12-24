import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { InterviewStore } from "./interview.store";

export function eligibleJob(p: Awaited<ReturnType<InterviewStore["participants"]>>, expectedJob?: string) {
    if (!p?.orgActive || !p.candidateActive || !p.interviewerActive ||
        p.interviewerRole !== "interviewer" || (expectedJob && p.jobId !== expectedJob) ||
        !["shortlisted", "interview"].includes(p.candidateStatus) ||
        !["draft", "published"].includes(p.jobStatus)) return null;
    return p.jobId;
}

export const id = z.string().regex(/^[0-9a-f]{24}$/i);
export const timing = z.strictObject({
    startsAt: z.iso.datetime({ offset: true }),
    durationMinutes: z.number().int().min(15).max(180).multipleOf(15)
});

export const schedule = timing.extend({ candidateId: id, interviewerId: id });
export const keyBody = z.strictObject({ roomKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export class InterviewError extends Error {
    constructor(public statusCode: number, message: string) { super(message); }
}

export function windowFor(input: z.infer<typeof timing>, now = Date.now()) {
    const start = Date.parse(input.startsAt);
    const quarter = 15 * 60000;
    if (!Number.isFinite(start) || start <= now || start % quarter !== 0) {
        throw new InterviewError(400, "Choose a future quarter-hour boundary");
    }
    return {
        startsAt: new Date(start),
        endsAt: new Date(start + input.durationMinutes * 60000),
        slots: Array.from({ length: input.durationMinutes / 15 },
            (_, i) => new Date(start + i * quarter))
    };
}

export const digest = (key: string) => createHash("sha256").update(key).digest("hex");

export function issueKey() {
    const roomKey = randomBytes(32).toString("base64url");
    return { roomKey, roomKeyHash: digest(roomKey) };
}

export function canEnter(startsAt: Date, endsAt: Date, now = Date.now()) {
    return now >= startsAt.getTime() - 10 * 60000 && now < endsAt.getTime();
}
