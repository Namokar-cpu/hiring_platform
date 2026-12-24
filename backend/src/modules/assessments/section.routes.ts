import { Router } from "express";

import {
    create,
    update,
    remove,
    assign,
    unassign,
    reorder
} from "./section.controller";

const router = Router({
    mergeParams: true
});


// Create section
router.post("/", create);


// Update section
router.patch("/:sectionId", update);


// Delete section
router.delete("/:sectionId", remove);


// Assign questions
router.post(
    "/:sectionId/questions",
    assign
);


// Reorder questions
router.patch(
    "/:sectionId/questions/reorder",
    reorder
);


// Remove assigned question
router.delete(
    "/:sectionId/questions/:questionId",
    unassign
);


export default router;