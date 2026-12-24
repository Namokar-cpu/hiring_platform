import { z } from "zod";
import { id, keyBody } from "./interview.logic";

const scope = { organizationId: id, interviewId: id };
const empty = z.strictObject({});
export const maxLength = 2000;
export const incoming = {
    "room:join": z.union([
        z.strictObject({ ...scope, jwt: z.string().min(1).max(4096) }),
        z.strictObject({ ...scope, accessToken: keyBody.shape.roomKey })
    ]),
    "room:leave": empty,
    "chat:send": z.strictObject({
        clientMessageId: z.uuid(),
        text: z.string().max(maxLength).trim().min(1)
    }),
    "chat:history": z.strictObject({
        before: id.optional(), limit: z.number().int().min(1).max(50).default(20)
    }),
    "interview:start": empty,
    "interview:end": empty
};

export type Inputs = { [K in keyof typeof incoming]: z.input<typeof incoming[K]> };
export type Participant = { role: "interviewer" | "candidate"; id: string };
export type Presence = "online" | "disconnected" | "reconnecting" | "left";
export type Message = Participant & {
    messageId: string;
    clientMessageId: string;
    text: string;
    createdAt: string;
};
export type Outputs = {
    "room:joined": { interviewId: string; self: Participant; started: boolean;
        participants: (Participant & { state: Presence })[] };
    "participant:joined": Participant;
    "participant:left": Participant;
    "participant:disconnected": Participant;
    "participant:reconnected": Participant;
    "chat:message": Message;
    "chat:history": { messages: Message[]; next?: string };
    "interview:start": { interviewId: string };
    "interview:end": { interviewId: string };
    "room:error": { code: "INVALID" | "DENIED" | "CONFLICT" | "RATE_LIMIT" | "UNAVAILABLE" };
};

// One instance per transport connection. emit targets this connection only.
export interface RoomSocket {
    on<K extends keyof Inputs>(event: K, handler: (payload: Inputs[K]) => Promise<void>): void;
    onDisconnect(handler: () => Promise<void>): void;
    emit<K extends keyof Outputs>(event: K, data: Outputs[K]): void;
}
