import app from "./app";
import { closeOverdueAttempts } from "./modules/attempts/attempt.service";
import { connectDB } from "./config/database";
import { ENV } from "./config/environment";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { createSocketAuth } from "./sockets/socket.auth";
import { createRoomManager } from "./sockets/socket.rooms";
import { MemoryPresenceStorage } from "./sockets/socket.presence";
import type { InterviewServer } from "./sockets/socket.types";
import { interviewRepository } from "./modules/interviews/interview.repository";

const httpServer = createServer(app);
const io: InterviewServer = new Server(httpServer, {
    cors: {
        origin: "http://localhost:5173",
        methods: ["GET", "POST"]
    }
});
io.use(createSocketAuth(interviewRepository, ENV.JWT_SECRET));
// Local mode until a dedicated Redis presence client is wired in.
const presenceStorage = new MemoryPresenceStorage();
const registerRooms = createRoomManager({
    storage: presenceStorage,
    graceMs: Number(process.env.INTERVIEW_RECONNECT_GRACE_MS ?? 30000)
});

io.on("connection", (socket) => {
    registerRooms(socket);
    console.log("User connected:", socket.id);

    socket.on("disconnect", () => {
        console.log("User disconnected:", socket.id);
    });
});
const startServer = async () => {

    await connectDB();

    const checkDeadlines = async () => {
        try {
            await closeOverdueAttempts();
        } catch (error) {
            console.error("Attempt deadline check failed", error instanceof Error ? error.name : "unknown");
        } finally {
            setTimeout(checkDeadlines, 30000).unref();
        }
    };
    void checkDeadlines();

    httpServer.listen(ENV.PORT, () => {
    console.log(`Server running on port ${ENV.PORT}`);
});

};

startServer();
