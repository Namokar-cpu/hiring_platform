export type TestCaseVisibility =
    | "public"
    | "hidden";


export interface CreateTestCaseInput {

    input: string;

    expectedOutput: string;

    visibility: TestCaseVisibility;

    order: number;

    explanation?: string;
}


export type UpdateTestCaseInput =
    Partial<CreateTestCaseInput>;


export interface TestCaseFilters {

    visibility?: TestCaseVisibility;

    page: number;

    limit: number;
}