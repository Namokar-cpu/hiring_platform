import { Router } from "express";

import {
    create,
    getAll,
    getById,
    update
} from "./organization.controller";

import {
    authenticate
} from "../../middleware/auth.middleware";

import {
    authorizeOrganization
} from "../../middleware/organization.middleware";

import membershipRoutes from "./membership.routes";

import jobRoutes from "../jobs/job.routes";

import assessmentRoutes from "../assessments/assessment.routes";

import questionRoutes from "../questions/question.routes";

import candidateRoutes from "../candidates/candidate.routes";
import invitationRoutes from "../invitations/invitation.routes";
import submissionRoutes from "../submissions/submission.routes";
import { interviews } from "../interviews/interview.routes";


const router = Router();


// Authentication

router.use(authenticate);


// Organization routes

router.post("/", create);

router.get("/", getAll);


// Membership routes

router.use(
    "/:organizationId/members",
    membershipRoutes
);


// Job routes

router.use(
    "/:organizationId/jobs",
    jobRoutes
);


// Assessment routes

router.use(
    "/:organizationId/assessments",
    assessmentRoutes
);


// Question routes

router.use(
    "/:organizationId/questions",
    questionRoutes
);


// Candidate routes

router.use(
    "/:organizationId/candidates",
    candidateRoutes
);


router.use("/:organizationId/invitations", invitationRoutes);
router.use("/:organizationId/submissions", submissionRoutes);
router.use("/:organizationId/interviews", interviews);

// Individual organization routes

router.get(
    "/:organizationId",

    authorizeOrganization(
        "owner",
        "recruiter",
        "interviewer"
    ),

    getById
);


router.patch(
    "/:organizationId",

    authorizeOrganization("owner"),

    update
);


export default router;
