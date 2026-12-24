import { Router } from "express";

import {
    create,
    getAll,
    getById,
    update,
    archive
} from "./question.controller";

import {
    authorizeOrganization
} from "../../middleware/organization.middleware";

import testcaseRoutes from "../testcases/testcase.routes";

const router = Router({
    mergeParams: true
});


// Authorization
router.use(
    authorizeOrganization("owner", "recruiter")
);


// Question management
router.post("/", create);

router.get("/", getAll);


// Test case management
router.use(
    "/:questionId/testcases",
    testcaseRoutes
);


// Individual question management
router.get("/:questionId", getById);

router.put("/:questionId", update);

router.patch("/:questionId/archive", archive);


export default router;