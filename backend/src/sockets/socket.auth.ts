import { authorize, type RoomInterviews } from "../modules/interviews/room.access";
import { incoming } from "../modules/interviews/room.events";
import type { InterviewSocket, SocketMiddleware } from "./socket.types";

type AccessCheck = Awaited<ReturnType<typeof authorize>>["recheck"];
const checks = new WeakMap<InterviewSocket, AccessCheck>();

export async function revalidate(socket: InterviewSocket) {
    const result = await checks.get(socket)?.();
    const { participant, organizationId, interviewId } = socket.data;
    if (!result || result.row.organizationId !== organizationId || result.row._id !== interviewId ||
        result.self.id !== participant.id || result.self.role !== participant.role) return null;
    return result.remainingMs;
}

export function createSocketAuth(interviews: RoomInterviews, jwtSecret: string,
    clock: () => number = Date.now): SocketMiddleware {
    return async (socket, next) => {
        const auth = socket.handshake.auth;
        // Do not retain bearer credentials on the connected socket.
        socket.handshake.auth = {};
        try {
            const credentials = incoming["room:join"].parse(auth);
            const { row, self, recheck } = await authorize(interviews, jwtSecret, credentials, clock);
            checks.set(socket, recheck);
            socket.data = {
                participant: self,
                organizationId: row.organizationId,
                interviewId: row._id
            };
        } catch {
            return next(new Error("Authentication failed"));
        }
        next();
    };
}
