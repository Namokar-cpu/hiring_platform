import { RoomError } from "../modules/interviews/room.access";
import { incoming } from "../modules/interviews/room.events";
import { InterviewPresence, MemoryPresenceStorage, presenceKey,
    type PresenceStorage, type Transition, type Action } from "./socket.presence";
import { revalidate } from "./socket.auth";
import type { InterviewSocket } from "./socket.types";

// One coordinator per namespace. Serialize membership changes within each interview.
export function createRoomManager(options: { storage?: PresenceStorage; graceMs?: number } = {}) {
    const presence = new InterviewPresence(options.storage ?? new MemoryPresenceStorage(), options.graceMs);
    const departures = new Map<string, NodeJS.Timeout>();
    const queues = new Map<string, Promise<void>>();
    const members = new Map<string, Set<InterviewSocket>>();
    const timers = new WeakMap<InterviewSocket, NodeJS.Timeout>();

    return function register(socket: InterviewSocket) {
        const { interviewId, organizationId, participant } = socket.data;
        const room = "interview:" + interviewId;
        let pending = 0;

        function identity(peer: InterviewSocket) {
            const { id, role } = peer.data.participant;
            return presenceKey(peer.data) + ":" + role + ":" + id;
        }

        function publish(peer: InterviewSocket, result: Transition) {
            const target = peer.nsp.to(room);
            const who = peer.data.participant;
            if (result.event === "joined") peer.to(room).emit("participant:joined", who);
            if (result.event === "reconnected") peer.to(room).emit("participant:reconnected", who);
            if (result.event === "disconnected") target.emit("participant:disconnected", who);
            if (result.event === "left") target.emit("participant:left", who);
            const recipients = result.event ? target : peer;
            recipients.emit("room:presence", result.people);
            recipients.emit("room:participants", result.people.filter(p => p.state === "online")
                .map(({ id, role }) => ({ id, role })));
        }

        function enqueue(action: () => Promise<void>) {
            const task = (queues.get(room) ?? Promise.resolve()).then(action).catch(error => {
                if (socket.connected) socket.emit("room:error", {
                    code: error instanceof RoomError ? error.code : "UNAVAILABLE"
                });
            });
            queues.set(room, task);
            void task.then(() => { if (queues.get(room) === task) queues.delete(room); });
        }

        async function cleanup(peer: InterviewSocket, action: Action, attempt = 0) {
            const key = identity(peer);
            let result;
            try {
                result = await presence.update(peer.data, action);
            } catch (error) {
                // Membership has already been removed locally. Retry only the scoped removal.
                if (attempt < 3) {
                    setTimeout(() => enqueue(() => cleanup(peer, action, attempt + 1)), 1000 * 2 ** attempt).unref();
                }
                throw error;
            }
            if (result.event) publish(peer, result);
            if (result.departure) {
                const { deadline, token } = result.departure;
                clearTimeout(departures.get(key));
                const expire = () => enqueue(async () => {
                    if (departures.get(key) !== timer) return;
                    if (deadline > Date.now()) {
                        timer = setTimeout(expire, deadline - Date.now()).unref();
                        departures.set(key, timer);
                        return;
                    }
                    departures.delete(key);
                    await cleanup(peer, { type: "expire", token });
                });
                let timer = setTimeout(expire, Math.max(0, deadline - Date.now())).unref();
                departures.set(key, timer);
            }
        }

        async function leave(peer: InterviewSocket, unexpected = false) {
            const group = members.get(room);
            if (!group?.delete(peer)) return;
            clearTimeout(timers.get(peer));
            timers.delete(peer);
            if (!group.size) members.delete(room);
            if (peer.connected) await peer.leave(room);
            await cleanup(peer, { type: unexpected ? "disconnect" : "leave", connection: peer.id });
        }

        async function validate(peer: InterviewSocket) {
            try {
                const remaining = await revalidate(peer);
                if (!remaining || peer.data.organizationId !== organizationId) throw new RoomError("DENIED");
                return remaining;
            } catch (error) {
                await leave(peer);
                throw error;
            }
        }

        async function handle(event: "room:join" | "room:leave" | "room:participants" | "room:presence") {
            if (!socket.connected) return;
            if (event === "room:leave") return leave(socket);
            const joined = members.get(room)?.has(socket);
            if (event !== "room:join" && !joined) throw new RoomError("DENIED");
            const expiresAt = Date.now() + await validate(socket);
            // Evict stale connections before sharing the roster with a new participant.
            for (const peer of members.get(room) ?? []) {
                if (peer === socket) continue;
                try {
                    await validate(peer);
                } catch (error) {
                    peer.emit("room:error", { code: error instanceof RoomError ? error.code : "UNAVAILABLE" });
                }
            }
            if (!socket.connected) return;
            if (event !== "room:join") {
                const result = await presence.update(socket.data, { type: "touch", connection: socket.id });
                if (event === "room:presence") socket.emit("room:presence", result.people);
                else socket.emit("room:participants", result.people.filter(p => p.state === "online")
                    .map(({ id, role }) => ({ id, role })));
                return;
            }
            const result = await presence.update(socket.data, { type: "join", connection: socket.id, expiresAt });
            if (!joined) {
                try {
                    if (socket.connected) await socket.join(room);
                    if (!socket.connected) throw new RoomError("DENIED");
                } catch (error) {
                    await cleanup(socket, { type: "leave", connection: socket.id });
                    throw error;
                }
                const group = members.get(room) ?? new Set<InterviewSocket>();
                group.add(socket);
                members.set(room, group);
                timers.set(socket, setTimeout(() => enqueue(async () => {
                    await leave(socket);
                    socket.emit("room:error", { code: "DENIED" });
                }), Math.max(0, expiresAt - Date.now())).unref());
            }
            clearTimeout(departures.get(identity(socket)));
            departures.delete(identity(socket));
            socket.emit("room:joined", { interviewId, organizationId, participant });
            publish(socket, result);
        }

        for (const event of ["room:join", "room:leave", "room:participants", "room:presence"] as const) {
            socket.on(event, (...args) => {
                if (args.length > 1 || !incoming["room:leave"].optional().safeParse(args[0]).success) {
                    socket.emit("room:error", { code: "INVALID" });
                    return;
                }
                if (pending >= 5) {
                    socket.emit("room:error", { code: "RATE_LIMIT" });
                    return;
                }
                pending++;
                enqueue(async () => {
                    try { await handle(event); } finally { pending--; }
                });
            });
        }
        // Only restore a previously joined identity, after a fresh authenticated handshake.
        enqueue(async () => {
            if (departures.has(identity(socket))) await handle("room:join");
        });
        socket.once("disconnect", reason => enqueue(() => leave(socket,
            reason !== "client namespace disconnect" && reason !== "server namespace disconnect")));
    };
}
