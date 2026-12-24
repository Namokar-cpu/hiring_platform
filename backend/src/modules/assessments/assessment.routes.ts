import { Router } from "express";

import {
    create,
    getAll,
    getById,
    update,
    archive
} from "./assessment.controller";

import {
    preview,
    publish
} from "./publication.controller";

import {
    authorizeOrganization
} from "../../middleware/organization.middleware";

import { generate } from "./generation.controller";
import sectionRoutes from "./section.routes";

const router = Router({
    mergeParams: true
});


// Organization authorization

router.use(
    authorizeOrganization("owner", "recruiter")
);


// Assessment routes

router.post("/", create);
router.post("/generate", generate);

router.get("/", getAll);


// Section routes

router.use(
    "/:assessmentId/sections",
    sectionRoutes
);


// Publication routes

router.get(
    "/:assessmentId/preview",
    preview
);

router.post(
    "/:assessmentId/publish",
    publish
);


// Individual assessment routes

router.get(
    "/:assessmentId",
    getById
);

router.patch(
    "/:assessmentId",
    update
);

router.patch(
    "/:assessmentId/archive",
    archive
);

export default router;