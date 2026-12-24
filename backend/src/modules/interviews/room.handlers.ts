import { randomUUID } from "node:crypto";
import { authorize, RoomError, type RoomInterviews } from "./room.access";
import { incoming, type Inputs, type Outputs, type Participant, type RoomSocket } from "./room.events";
import type { RoomStore, ChatStore, Room } from "./room.store";

type Options = {
    interviews: RoomInterviews;
    rooms: RoomStore;
    chat: ChatStore;
    jwtSecret: string;
    clock?: () => number;
    graceMs?: number;
    onBackgroundError?: (operation: "expire" | "close" | "disconnect") => void;
};

type Session = {
    connection: string;
    socket: RoomSocket;
    credentials: Inputs["room:join"];
    self: Participant;
    key: string;
    room: Room;
};

export function createRoomHandlers(options: Options) {
    const { interviews, rooms, chat, jwtSecret, clock = Date.now, graceMs = 30000 } = options;
    if (!jwtSecret || !Number.isSafeInteger(graceMs) || graceMs < 0 || graceMs > 2147483647) {
        throw new Error("Invalid room configuration");
    }
    const sessions = new Map<string, Session>();
    const queues = new Map<string, Promise<void>>();
    const deadlines = new Map<string, NodeJS.Timeout>();

    // Serialize a room's lifecycle, delivery and disconnects without blocking other rooms.
    function run(key: string, action: () => Promise<void>) {
        const task = (queues.get(key) ?? Promise.resolve()).then(action);
        const tail = task.catch(() => {});
        queues.set(key, tail);
        void tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
        return task;
    }

    function report(socket: RoomSocket, error: unknown) {
        socket.emit("room:error", { code: error instanceof RoomError ? error.code : "UNAVAILABLE" });
    }

    async function remove(s: Session, disconnect = false) {
        if (!sessions.delete(s.connection)) return;
        const deadline = disconnect && graceMs ? clock() + graceMs : null;
        const result = await rooms.leave(s.key, s.self, s.connection, deadline);
        if (result === "additional") return;
        if (result === "disconnected" && deadline !== null) {
            const { key, self } = s;
            setTimeout(() => {
                void run(key, async () => {
                    if (await rooms.expire(key, self, deadline)) {
                        await broadcast(key, "participant:left", self);
                    }
                }).catch(() => options.onBackgroundError?.("expire"));
            }, Math.max(0, deadline - clock())).unref();
        }
        await broadcast(s.key, result === "left" ? "participant:left" : "participant:disconnected", s.self);
    }

    async function check(s: Session) {
        if (sessions.get(s.connection) !== s) throw new RoomError("DENIED");
        const { row, self } = await authorize(interviews, jwtSecret, s.credentials, clock);
        if (self.id !== s.self.id || self.role !== s.self.role) throw new RoomError("DENIED");
        return row;
    }

    async function recipients(key: string) {
        const active: Session[] = [];
        for (const s of [...sessions.values()]) {
            if (s.key !== key) continue;
            try {
                await check(s);
                active.push(s);
            } catch (error) {
                report(s.socket, error);
                if (error instanceof RoomError) {
                    sessions.delete(s.connection);
                    await rooms.leave(key, s.self, s.connection, null);
                }
            }
        }
        return active;
    }

    async function broadcast<K extends keyof Outputs>(key: string, event: K, data: Outputs[K]) {
        for (const s of await recipients(key)) s.socket.emit(event, data);
    }

    async function close(key: string) {
        clearTimeout(deadlines.get(key));
        deadlines.delete(key);
        for (const s of sessions.values()) {
            if (s.key !== key) continue;
            sessions.delete(s.connection);
            report(s.socket, new RoomError("DENIED"));
        }
        await rooms.clear(key);
    }

    function scheduleClose(key: string, endsAt: number) {
        clearTimeout(deadlines.get(key));
        const timer = setTimeout(() => {
            void run(key, async () => {
                if (deadlines.get(key) === timer) await close(key);
            }).catch(() => options.onBackgroundError?.("close"));
        }, Math.max(0, endsAt - clock()));
        deadlines.set(key, timer.unref());
    }

    async function join(socket: RoomSocket, connection: string, credentials: Inputs["room:join"], key: string) {
        if (sessions.has(connection)) throw new RoomError("CONFLICT");
        const { row, self } = await authorize(interviews, jwtSecret, credentials, clock);
        const room = { organizationId: row.organizationId, interviewId: row._id };
        const result = await rooms.join(key, self, connection, clock(), +row.endsAt);
        sessions.set(connection, { socket, connection, credentials, self, key, room });
        scheduleClose(key, +row.endsAt);
        if (result !== "additional") {
            await broadcast(key, result === "joined" ? "participant:joined" : "participant:reconnected", self);
        }
        if (sessions.has(connection)) socket.emit("room:joined", {
            interviewId: row._id, self, started: await rooms.started(key), participants: await rooms.members(key)
        });
    }

    async function act(s: Session, event: keyof Inputs, payload: unknown) {
        if (event === "room:leave") return remove(s);
        const row = await check(s).catch(async error => {
            if (error instanceof RoomError) await remove(s);
            throw error;
        });
        const { room, key, self, socket } = s;
        if (event === "chat:send") {
            const { text, clientMessageId } = incoming[event].parse(payload);
            if (!await rooms.allow(key, self, clock())) throw new RoomError("RATE_LIMIT");
            const clientId = clientMessageId.toLowerCase();
            const saved = await chat.insert(room, self, clientId, text);
            if (!saved) throw new RoomError("CONFLICT");
            return broadcast(key, "chat:message", {
                ...self, messageId: saved.messageId, createdAt: saved.createdAt, text, clientMessageId: clientId
            });
        }
        if (event === "chat:history") {
            const { before, limit } = incoming[event].parse(payload);
            const rows = await chat.history(room, before, limit + 1);
            const messages = rows.slice(0, limit).map(({ id, role, messageId, createdAt, text, clientMessageId }) =>
                ({ id, role, messageId, createdAt, text, clientMessageId }));
            await check(s);
            socket.emit("chat:history", { messages, next: rows.length > limit ? messages.at(-1)?.messageId : undefined });
            return;
        }
        if (self.role !== "interviewer") throw new RoomError("DENIED");
        if (clock() < +row.startsAt) throw new RoomError("CONFLICT");
        if (event === "interview:start") {
            if (!await rooms.start(key)) throw new RoomError("CONFLICT");
            return broadcast(key, event, { interviewId: row._id });
        }
        if (event === "interview:end") {
            if (!await rooms.started(key)) throw new RoomError("CONFLICT");
            const targets = await recipients(key);
            if (!targets.includes(s)) throw new RoomError("DENIED");
            const updated = await interviews.change(row.organizationId, row._id, row.revision, {
                status: "completed", completedAt: new Date(clock()), roomKeyHash: null
            });
            if (!updated) throw new RoomError("CONFLICT");
            for (const target of targets) {
                sessions.delete(target.connection);
                target.socket.emit(event, { interviewId: row._id });
            }
            await close(key);
        }
    }

    return function register(socket: RoomSocket) {
        const connection = randomUUID();
        let disconnected = false;
        let pending = 0;
        let queue = Promise.resolve();

        function enqueue(work: () => Promise<void>) {
            queue = queue.then(work).catch(error => {
                if (!disconnected) report(socket, error);
                else options.onBackgroundError?.("disconnect");
            });
            return queue;
        }

        for (const event of Object.keys(incoming) as (keyof Inputs)[]) {
            socket.on(event, async payload => {
                if (disconnected) return;
                if (pending >= 20) return report(socket, new RoomError("RATE_LIMIT"));
                pending++;
                try {
                    await enqueue(async () => {
                        if (disconnected) return;
                        if (event === "room:join") {
                            const parsed = incoming[event].safeParse(payload);
                            if (!parsed.success) throw new RoomError("INVALID");
                            const { organizationId, interviewId } = parsed.data;
                            const key = ("interview:" + organizationId + ":" + interviewId).toLowerCase();
                            return run(key, () => join(socket, connection, parsed.data, key));
                        }
                        const s = sessions.get(connection);
                        if (!s) throw new RoomError("DENIED");
                        const parsed = incoming[event].safeParse(payload);
                        if (!parsed.success) throw new RoomError("INVALID");
                        return run(s.key, () => act(s, event, parsed.data));
                    });
                } finally {
                    pending--;
                }
            });
        }
        socket.onDisconnect(() => {
            disconnected = true;
            return enqueue(async () => {
                const s = sessions.get(connection);
                if (s) await run(s.key, () => remove(s, true));
            });
        });
    };
}
