import type { Server, Socket } from "socket.io";
import type { Inputs, Outputs, Participant } from "../modules/interviews/room.events";
import type { Presence } from "./socket.presence";

export type SocketAuth = Inputs["room:join"];

export interface SocketData {
    participant: Participant;
    organizationId: string;
    interviewId: string;
}

type ClientEvents = {
    "room:join": (payload?: Record<string, never>) => void;
    "room:leave": (payload?: Record<string, never>) => void;
    "room:participants": (payload?: Record<string, never>) => void;
    "room:presence": (payload?: Record<string, never>) => void;
};
type ServerEvents = {
    "room:joined": (data: SocketData) => void;
    "room:participants": (participants: Participant[]) => void;
    "participant:joined": (participant: Participant) => void;
    "participant:left": (participant: Participant) => void;
    "participant:disconnected": (participant: Participant) => void;
    "participant:reconnected": (participant: Participant) => void;
    "room:presence": (people: Presence[]) => void;
    "room:error": (error: Outputs["room:error"]) => void;
};

export type InterviewSocket = Socket<ClientEvents, ServerEvents, {}, SocketData>;
export type InterviewServer = Server<ClientEvents, ServerEvents, {}, SocketData>;
export type SocketMiddleware = Parameters<InterviewServer["use"]>[0];
