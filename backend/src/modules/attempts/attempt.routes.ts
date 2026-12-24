import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { codingLanguages } from "../questions/question.types";
import { id, verifySchema } from "../invitations/invitation.validation";
import { AttemptError, runAttempt } from "./attempt.service";

const router = Router();
const saveSchema = verifySchema.extend({
    questionId: id,
    language: z.enum(codingLanguages).optional(),
    revision: z.number().int().nonnegative(),
    answer: z.union([z.number().int().nonnegative(), z.string().max(50000)])
});

router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

for (const kind of ["start", "resume", "submit"] as const) {
    router.post("/" + kind, async (req, res) => {
        const { token } = verifySchema.parse(req.body);
        const attempt = await runAttempt(token, { kind });
        res.json({ success: true, attempt });
    });
}

router.patch("/answers", async (req, res) => {
    const { token, ...data } = saveSchema.parse(req.body);
    const attempt = await runAttempt(token, { kind: "save", ...data });
    if (attempt.status === "timed-out") {
        res.status(409).json({ success: false, message: "Time expired", attempt });
        return;
    }
    res.json({ success: true, attempt });
});

const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof z.ZodError) {
        res.status(400).json({ success: false, message: "Invalid attempt request" });
    } else if (error instanceof AttemptError) {
        res.status(error.statusCode).json({ success: false, message: error.message });
    } else if (error?.code === 11000 || error?.name === "VersionError") {
        res.status(409).json({ success: false, message: "Attempt changed. Resume and retry." });
    } else {
        next(error);
    }
};
router.use(errors);
export default router;
