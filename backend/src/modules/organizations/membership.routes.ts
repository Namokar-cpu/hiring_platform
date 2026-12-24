import { Router } from "express";

import {
    add,
    getAll,
    update,
    remove
} from "./membership.controller";

import {
    authorizeOrganization
} from "../../middleware/organization.middleware";

const router = Router({
    mergeParams: true
});

router.use(authorizeOrganization("owner"));

router.post("/", add);

router.get("/", getAll);

router.patch("/:membershipId", update);

router.delete("/:membershipId", remove);

export default router;