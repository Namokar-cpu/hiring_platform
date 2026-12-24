import { Router, type Request, type ErrorRequestHandler } from "express";
import { z } from "zod";
import type { Change, InterviewRow, InterviewStore, Scope } from "./interview.store";
import { interviewRepository } from "./interview.repository";
import { id, schedule, timing, keyBody, windowFor, canEnter,
    digest, issueKey, InterviewError, eligibleJob } from "./interview.logic";

const unavailable = () => new InterviewError(404, "Interview unavailable");
const paging = z.strictObject({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20)
});

function present(doc: InterviewRow) {
    const { _id, organizationId, jobId, interviewerId, candidateId, startsAt, endsAt, status } = doc;
    return { _id, organizationId, jobId, interviewerId, candidateId, startsAt, endsAt, status };
}

// Mount interviews below the existing authenticated organization router.
export function createInterviewRoutes(db: InterviewStore, clock = Date.now) {
    const interviews = Router({ mergeParams: true });
    const rooms = Router();
    for (const router of [interviews, rooms]) {
        router.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
    }

    async function access(req: Request, manage = false): Promise<Scope> {
        if (!req.user) throw new InterviewError(401, "Authentication required");
        const organizationId = id.parse(req.params.organizationId);
        const user = req.user.userId;
        const role = await db.activeRole(organizationId, user);
        if (role === "owner" || role === "recruiter") return { organizationId };
        if (!manage && role === "interviewer") return { organizationId, interviewerId: user };
        throw new InterviewError(403, "Insufficient permissions");
    }

    async function eligible(org: string, candidate: string, interviewer: string, expectedJob?: string) {
        const p = await db.participants(org, candidate, interviewer);
        const jobId = eligibleJob(p, expectedJob);
        if (!jobId) throw unavailable();
        return jobId;
    }

    interviews.post("/", async (req: Request, res) => {
        const { organizationId } = await access(req, true);
        const data = schedule.parse(req.body);
        const { candidateId, interviewerId } = data;
        const jobId = await eligible(organizationId, candidateId, interviewerId);
        const { roomKey, roomKeyHash } = issueKey();
        const row = await db.insert({ organizationId, jobId, candidateId, interviewerId,
            status: "scheduled", createdBy: req.user!.userId, roomKeyHash, ...windowFor(data, clock()) });
        res.status(201).json({ success: true, interview: present(row), roomKey });
    });

    interviews.get("/", async (req: Request, res) => {
        const scope = await access(req);
        const { page, limit } = paging.parse(req.query);
        const rows = await db.list(scope, (page - 1) * limit, limit);
        res.json({ success: true, interviews: rows.map(present), page, limit });
    });

    interviews.get("/:interviewId", async (req: Request, res) => {
        const row = await db.get(await access(req), id.parse(req.params.interviewId));
        if (!row) throw unavailable();
        res.json({ success: true, interview: present(row) });
    });

    for (const action of ["reschedule", "rotate-key", "cancel", "complete"] as const) {
        interviews.patch("/:interviewId/" + action, async (req: Request, res) => {
            const scope = await access(req, true);
            const row = await db.get(scope, id.parse(req.params.interviewId));
            if (!row) throw unavailable();
            if (row.status !== "scheduled") throw new InterviewError(409, "Interview closed");
            const now = new Date(clock());
            let change: Change;
            let roomKey: string | undefined;
            if (action === "complete") {
                if (now < row.startsAt) throw new InterviewError(409, "Interview has not started");
                change = { status: "completed", completedAt: now, roomKeyHash: null };
            } else if (action === "cancel") {
                change = { status: "cancelled", cancelledAt: now, roomKeyHash: null };
            } else {
                if (now >= row.endsAt || (action === "reschedule" && now >= row.startsAt)) {
                    throw new InterviewError(409, "Interview can no longer be changed");
                }
                await eligible(row.organizationId, row.candidateId, row.interviewerId, row.jobId);
                const key = issueKey();
                roomKey = key.roomKey;
                change = { roomKeyHash: key.roomKeyHash };
                if (action === "reschedule") change.timing = windowFor(timing.parse(req.body), clock());
            }
            const updated = await db.change(scope.organizationId, row._id, row.revision, change);
            if (!updated) throw new InterviewError(409, "Interview changed. Refresh and retry.");
            res.json({ success: true, interview: present(updated), roomKey });
        });
    }

    rooms.post("/verify", async (req, res) => {
        const { roomKey } = keyBody.parse(req.body);
        const row = await db.byHash(digest(roomKey));
        if (!row || row.status !== "scheduled" || !canEnter(row.startsAt, row.endsAt, clock())) {
            throw unavailable();
        }
        await eligible(row.organizationId, row.candidateId, row.interviewerId, row.jobId);
        res.json({ success: true, interviewId: row._id, startsAt: row.startsAt, endsAt: row.endsAt });
    });

    const errors: ErrorRequestHandler = (error, _req, res, next) => {
        if (error instanceof z.ZodError) {
            res.status(400).json({ success: false, message: "Invalid interview request" });
        } else if (error instanceof InterviewError) {
            res.status(error.statusCode).json({ success: false, message: error.message });
        } else if (error?.code === 11000 || error?.name === "VersionError") {
            res.status(409).json({ success: false, message: "Slot taken or interview changed" });
        } else next(error);
    };
    interviews.use(errors);
    rooms.use(errors);
    return { interviews, rooms };
}

export const { interviews, rooms } = createInterviewRoutes(interviewRepository);
