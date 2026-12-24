import type { Message, Participant, Presence } from "./room.events";

export type Room = { organizationId: string; interviewId: string };
export type Member = Participant & { state: Presence };

// The adapter must scope every operation by both IDs. Insert atomically and
// return null on duplicate clientMessageId for the same sender and room.
export interface ChatStore {
    insert(room: Room, sender: Participant, clientMessageId: string, text: string):
        Promise<{ messageId: string; createdAt: string } | null>;
    // Descending _id, strictly before the supplied cursor.
    history(room: Room, before: string | undefined, limit: number): Promise<Message[]>;
}

// Each mutation is atomic per room. Redis implementations should expire
// room data at endsAt and use connection IDs as set members.
export interface RoomStore {
    join(key: string, who: Participant, connection: string, now: number, endsAt: number):
        Promise<"joined" | "reconnected" | "additional">;
    leave(key: string, who: Participant, connection: string, deadline: number | null):
        Promise<"left" | "disconnected" | "additional">;
    expire(key: string, who: Participant, deadline: number): Promise<boolean>;
    members(key: string): Promise<Member[]>;
    allow(key: string, who: Participant, now: number): Promise<boolean>;
    start(key: string): Promise<boolean>;
    started(key: string): Promise<boolean>;
    clear(key: string): Promise<void>;
}

type Entry = { who: Participant; connections: Set<string>; deadline?: number };
type State = {
    members: Map<string, Entry>;
    messages: Map<string, number[]>;
    started: boolean;
    endsAt: number;
};
const identity = (who: Participant) => who.role + ":" + who.id;

// Single-process implementation for tests. No persistence or cross-node fanout.
export class MemoryRoomStore implements RoomStore {
    private rooms = new Map<string, State>();

    async join(key: string, who: Participant, connection: string, now: number, endsAt: number) {
        let room = this.rooms.get(key);
        if (!room || room.endsAt <= now) {
            room = { members: new Map(), messages: new Map(), started: false, endsAt };
            this.rooms.set(key, room);
        }
        room.endsAt = endsAt;
        const entry: Entry = room.members.get(identity(who)) ?? { who, connections: new Set() };
        const result = entry.connections.size ? "additional" :
            entry.deadline && entry.deadline > now ? "reconnected" : "joined";
        entry.connections.add(connection);
        delete entry.deadline;
        room.members.set(identity(who), entry);
        return result;
    }

    async leave(key: string, who: Participant, connection: string, deadline: number | null) {
        const room = this.rooms.get(key);
        const entry = room?.members.get(identity(who));
        if (!entry?.connections.delete(connection) || entry.connections.size) return "additional";
        if (deadline === null) {
            room!.members.delete(identity(who));
            return "left";
        }
        entry.deadline = deadline;
        return "disconnected";
    }

    async expire(key: string, who: Participant, deadline: number) {
        const members = this.rooms.get(key)?.members;
        const entry = members?.get(identity(who));
        if (!entry || entry.connections.size || entry.deadline !== deadline) return false;
        return members!.delete(identity(who));
    }

    async members(key: string): Promise<Member[]> {
        return Array.from(this.rooms.get(key)?.members.values() ?? [], entry => ({
            ...entry.who, state: entry.connections.size ? "online" : "reconnecting"
        }));
    }

    async allow(key: string, who: Participant, now: number) {
        const room = this.rooms.get(key);
        if (!room) return false;
        const times = (room.messages.get(identity(who)) ?? []).filter(t => t > now - 10000);
        if (times.length >= 10) return false;
        room.messages.set(identity(who), [...times, now]);
        return true;
    }

    async start(key: string) {
        const room = this.rooms.get(key);
        if (!room || room.started) return false;
        room.started = true;
        return true;
    }

    async started(key: string) { return this.rooms.get(key)?.started ?? false; }
    async clear(key: string) { this.rooms.delete(key); }
}
