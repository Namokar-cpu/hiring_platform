import { randomUUID } from "node:crypto";
import type { Participant } from "../modules/interviews/room.events";
import type { SocketData } from "./socket.types";

export type Presence = Participant & {
    state: "online" | "disconnected" | "left";
    lastActivityAt: number;
    disconnectedAt: number | null;
};

type RecordData = Presence & {
    connections: { id: string; expiresAt: number }[];
    departure?: { token: string; deadline: number };
};
type Document = {
    organizationId: string;
    interviewId: string;
    people: RecordData[];
};

export type Action =
    | { type: "join"; connection: string; expiresAt: number }
    | { type: "leave" | "disconnect"; connection: string }
    | { type: "expire"; token: string }
    | { type: "touch"; connection: string };

export type Transition = {
    event?: "joined" | "disconnected" | "reconnected" | "left";
    departure?: RecordData["departure"];
    people: Presence[];
};

export interface PresenceStorage {
    read(key: string): Promise<string | null>;
    // Compare and replace the entire small interview roster in one atomic operation.
    replace(key: string, expected: string | null, value: string | null, ttlMs: number): Promise<boolean>;
}

export class MemoryPresenceStorage implements PresenceStorage {
    private records = new Map<string, { value: string; timer: NodeJS.Timeout }>();

    async read(key: string) { return this.records.get(key)?.value ?? null; }

    async replace(key: string, expected: string | null, value: string | null, ttlMs: number) {
        const previous = this.records.get(key);
        if ((previous?.value ?? null) !== expected) return false;
        clearTimeout(previous?.timer);
        if (value === null) this.records.delete(key);
        else {
            const timer = setTimeout(() => this.records.delete(key), ttlMs).unref();
            this.records.set(key, { value, timer });
        }
        return true;
    }
}

export function presenceKey({ organizationId, interviewId }: SocketData) {
    return "interview:presence:v1:" + organizationId + ":" + interviewId;
}

function apply(doc: Document, participant: Participant, action: Action, now: number, grace: number) {
    const result: Transition = { people: [] };
    for (const p of doc.people) {
        p.connections = p.connections.filter(c => c.expiresAt > now ||
            ((action.type === "leave" || action.type === "disconnect") && c.id === action.connection));
    }
    let person = doc.people.find(p => p.id === participant.id && p.role === participant.role);
    if (action.type === "join") {
        if (action.expiresAt <= now) throw new Error("Access expired");
        if (!person) {
            person = { ...participant, connections: [], state: "online", lastActivityAt: now, disconnectedAt: null };
            doc.people.push(person);
        }
        if (!person.connections.length) {
            result.event = person.departure && now < person.departure.deadline ? "reconnected" : "joined";
        }
        delete person.departure;
        person.disconnectedAt = null;
        person.lastActivityAt = now;
        person.state = "online";
        if (!person.connections.some(c => c.id === action.connection)) {
            person.connections.push({ id: action.connection, expiresAt: action.expiresAt });
        }
    } else if (action.type === "expire") {
        if (person?.state === "disconnected" && person.departure?.token === action.token &&
            now >= person.departure.deadline && !person.connections.length) {
            person.state = "left";
            result.event = "left";
        }
    } else if (action.type === "touch") {
        if (!person?.connections.some(c => c.id === action.connection)) throw new Error("Presence unavailable");
        person.lastActivityAt = now;
    } else if (person?.connections.some(c => c.id === action.connection)) {
        person.connections = person.connections.filter(c => c.id !== action.connection);
        person.lastActivityAt = now;
        if (!person.connections.length) {
            if (action.type === "disconnect" && grace > 0) {
                person.state = "disconnected";
                person.disconnectedAt = now;
                person.departure = { token: randomUUID(), deadline: now + grace };
                result.departure = person.departure;
                result.event = "disconnected";
            } else {
                person.state = "left";
                result.event = "left";
            }
        }
    }
    // Only the matching departure may finalize a disconnect. Allow a short
    // cleanup window for delayed timers before pruning abandoned records.
    doc.people = doc.people.filter(p => (p.state === "disconnected" && p.departure &&
        p.departure.deadline + 60000 > now) || p.connections.length > 0);
    result.people = doc.people.map(({ id, role, state, lastActivityAt, disconnectedAt }) =>
        ({ id, role, state, lastActivityAt, disconnectedAt }));
    return result;
}

export class InterviewPresence {
    constructor(private storage: PresenceStorage, readonly graceMs = 30000,
        private clock: () => number = Date.now) {
        if (!Number.isSafeInteger(graceMs) || graceMs < 0 || graceMs > 86400000) {
            throw new Error("Invalid interview reconnect grace period");
        }
    }

    async update(data: SocketData, action: Action): Promise<Transition> {
        const key = presenceKey(data);
        const { organizationId, interviewId, participant } = data;
        for (let attempt = 0; attempt < 8; attempt++) {
            const raw = await this.storage.read(key);
            const doc: Document = raw === null ? { organizationId, interviewId, people: [] } : JSON.parse(raw);
            if (doc.organizationId !== organizationId || doc.interviewId !== interviewId) {
                throw new Error("Invalid interview presence scope");
            }
            const now = this.clock();
            const result = apply(doc, participant, action, now, this.graceMs);
            const deadlines = doc.people.flatMap(p => p.departure ? [p.departure.deadline] :
                p.connections.map(c => c.expiresAt));
            const ttl = Math.max(now, ...deadlines) - now + 60000;
            const value = doc.people.length ? JSON.stringify({ ...doc, version: randomUUID() }) : null;
            if (await this.storage.replace(key, raw, value, ttl)) return result;
        }
        throw new Error("Concurrent presence updates");
    }
}
