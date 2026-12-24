import type { CodingLanguage } from "../../../backend/src/modules/questions/question.types";

export interface Program {
    language: CodingLanguage;
    source: string;
    args: unknown[];
}

export type Execution = { ok: true; value: unknown } | { ok: false };
export type Sandbox = (program: Program) => Promise<Execution>;
