import { Router, Request, ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { authorizeOrganization } from "../../middleware/organization.middleware";
import { createSchema, filtersSchema, id, verifySchema } from "./invitation.validation";
import { issue, list, detail, revoke, verify, InvitationError } from "./invitation.service";

const router = Router({ mergeParams: true });
export const publicInvitations = Router();

router.use(authorizeOrganization("owner", "recruiter"));

router.post("/", async (req: Request, res) => {
    const data = await issue(id.parse(req.params.organizationId), req.user!.userId,
        createSchema.parse(req.body));
    res.set("Cache-Control", "no-store").status(201).json({ success: true, ...data });
});

const resendSchema = createSchema.pick({ expiresInHours: true });
router.post("/:invitationId/resend", async (req: Request, res) => {
    const data = await issue(id.parse(req.params.organizationId), req.user!.userId, {
        invitationId: id.parse(req.params.invitationId),
        ...resendSchema.parse(req.body ?? {})
    });
    res.set("Cache-Control", "no-store").json({ success: true, ...data });
});

router.get("/", async (req: Request, res) => {
    const data = await list(id.parse(req.params.organizationId), filtersSchema.parse(req.query));
    res.json({ success: true, ...data });
});

router.get("/:invitationId", async (req: Request, res) => {
    const invitation = await detail(id.parse(req.params.organizationId), id.parse(req.params.invitationId));
    res.json({ success: true, invitation });
});

router.patch("/:invitationId/revoke", async (req: Request, res) => {
    const invitation = await revoke(id.parse(req.params.organizationId),
        id.parse(req.params.invitationId), req.user!.userId);
    res.json({ success: true, invitation });
});

publicInvitations.post("/verify", async (req: Request, res) => {
    res.set("Cache-Control", "no-store");
    const assessment = await verify(verifySchema.parse(req.body).token);
    res.json({ success: true, assessment });
});

const handleError: ErrorRequestHandler = (error, req, res, next) => {
    if (error instanceof ZodError) {
        res.status(400).json({ success: false, message: "Invalid invitation request", errors: error.issues });
    } else if (error instanceof InvitationError) {
        res.status(error.statusCode).json({ success: false, message: error.message });
    } else if (error?.code === 11000) {
        res.status(409).json({ success: false, message: "Invitation already exists" });
    } else {
        next(error);
    }
};

router.use(handleError);
publicInvitations.use(handleError);
export default router;

