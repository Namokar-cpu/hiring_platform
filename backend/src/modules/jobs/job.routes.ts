import { Router } from "express";

import {
    create,
    getAll,
    getById,
    update,
    changeStatus
} from "./job.controller";

import {
    authorizeOrganization
} from "../../middleware/organization.middleware";

const router = Router({
    mergeParams: true
});

router.use(
    authorizeOrganization("owner", "recruiter")
);

router.post("/", create);

router.get("/", getAll);

router.get("/:jobId", getById);

router.patch("/:jobId", update);

router.patch("/:jobId/status", changeStatus);

export default router;