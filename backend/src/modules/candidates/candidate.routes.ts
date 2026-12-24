import { Router } from "express";

import {
    create,
    getAll,
    getById,
    update,
    updateStatus,
    archive
} from "./candidate.controller";

import {
    authorizeOrganization
} from "../../middleware/organization.middleware";


const router = Router({
    mergeParams: true
});


// Organization authorization

router.use(
    authorizeOrganization(
        "owner",
        "recruiter"
    )
);


// Candidate routes

router.post("/", create);

router.get("/", getAll);

router.get(
    "/:candidateId",
    getById
);

router.patch(
    "/:candidateId",
    update
);

router.patch(
    "/:candidateId/status",
    updateStatus
);

router.patch(
    "/:candidateId/archive",
    archive
);


export default router;