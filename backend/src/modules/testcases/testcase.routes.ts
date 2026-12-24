import { Router } from "express";

import {
    create,
    getAll,
    getById,
    update,
    remove
} from "./testcase.controller";

const router = Router({
    mergeParams: true
});


// Create test case
router.post("/", create);


// Get all test cases
router.get("/", getAll);


// Get individual test case
router.get("/:testcaseId", getById);


// Update test case
router.patch("/:testcaseId", update);


// Delete test case
router.delete("/:testcaseId", remove);


export default router;