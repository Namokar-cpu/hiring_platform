const { io } = require("socket.io-client");

const { SOCKET_URL, ORGANIZATION_ID, INTERVIEW_ID, INTERVIEWER_JWT, CANDIDATE_ACCESS_TOKEN } = process.env;
if (INTERVIEWER_JWT && CANDIDATE_ACCESS_TOKEN) {
    console.error("Set only one credential at a time.");
    process.exit(1);
}

const socket = io(SOCKET_URL || "http://localhost:3000", {
    auth: {
        organizationId: ORGANIZATION_ID,
        interviewId: INTERVIEW_ID,
        jwt: INTERVIEWER_JWT || undefined,
        accessToken: CANDIDATE_ACCESS_TOKEN || undefined
    },
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionAttempts: 10,
    timeout: 10000
});

let shouldJoin = true;
socket.on("connect", () => {
    console.log("Connected successfully");
    console.log("Commands: join, list, presence, drop, offline, reconnect, leave, quit");
    if (shouldJoin) socket.emit("room:join");
});

const commands = require("node:readline").createInterface({ input: process.stdin });
commands.on("line", line => {
    switch (line.trim()) {
        case "join": shouldJoin = true; socket.emit("room:join"); break;
        case "list": socket.emit("room:participants"); break;
        case "presence": socket.emit("room:presence"); break;
        case "drop": socket.io.engine.close(); break;
        case "offline": socket.io.reconnection(false); socket.io.engine.close(); break;
        case "reconnect": socket.io.reconnection(true); socket.connect(); break;
        case "leave": shouldJoin = false; socket.emit("room:leave"); break;
        case "quit": socket.disconnect(); commands.close(); break;
    }
});
socket.on("room:joined", ({ interviewId }) => console.log("Joined interview", interviewId));
socket.on("room:participants", people => console.log("Participants", people.map(p => p.role)));
socket.on("participant:joined", p => console.log("Joined", p.role));
socket.on("participant:left", p => console.log("Left", p.role));
socket.on("room:error", ({ code }) => console.error("Room error", code));
socket.on("participant:disconnected", p => console.log("Disconnected", p.role));
socket.on("participant:reconnected", p => console.log("Reconnected", p.role));
socket.on("room:presence", people => console.table(people.map(({ role, state, lastActivityAt, disconnectedAt }) =>
    ({ role, state, lastActivityAt, disconnectedAt }))));
socket.on("disconnect", reason => console.log("Disconnected", reason));
socket.io.on("reconnect_failed", () => console.log("Automatic retries stopped. Type reconnect to retry."));

socket.on("connect_error", (error) => {
    console.error(error.message === "Authentication failed" ? "Authentication failed" : "Connection failed");
    process.exitCode = 1;
    if (socket.active) return;
    commands.close();
    socket.disconnect();
});
