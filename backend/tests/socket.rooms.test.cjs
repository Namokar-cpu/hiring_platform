const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { createServer } = require("node:http");
const { once } = require("node:events");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const { io } = require("socket.io-client");
const { createSocketAuth } = require("../src/sockets/socket.auth");
const { createRoomManager } = require("../src/sockets/socket.rooms");
const { issueKey } = require("../src/modules/interviews/interview.logic");

const id = n => n.toString(16).padStart(24, "0");
async function wait(socket, event) {
    const [data] = await once(socket, event, { signal: AbortSignal.timeout(5000) });
    return data;
}
async function request(socket, event, reply, ...args) {
    const result = wait(socket, reply);
    socket.emit(event, ...args);
    return result;
}
const join = s => request(s, "room:join", "room:participants");
const list = s => request(s, "room:participants", "room:participants");

async function setup(t, options) {
    const secret = randomBytes(32).toString("hex");
    const http = createServer();
    const server = new Server(http);
    const clients = [];
    t.after(async () => {
        clients.forEach(s => s.disconnect());
        await new Promise(resolve => server.close(resolve));
    });
    let now = Date.now();
    const keys = [issueKey(), issueKey()];
    const rows = keys.map((_, i) => ({
        _id: id(i + 1), organizationId: id(3), candidateId: id(4 + i),
        interviewerId: id(6 + i), jobId: id(8), status: "scheduled",
        startsAt: new Date(now), endsAt: new Date(now + 900000)
    }));
    const db = {
        async get(scope, interviewId) {
            return rows.find(r => r._id === interviewId && r.organizationId === scope.organizationId &&
                r.interviewerId === scope.interviewerId) ?? null;
        },
        async byHash(hash) { return rows[keys.findIndex(k => k.roomKeyHash === hash)] ?? null; },
        async participants() {
            return { orgActive: true, candidateActive: true, interviewerActive: true, interviewerRole: "interviewer",
                jobId: id(8), jobStatus: "published", candidateStatus: "shortlisted" };
        }
    };
    server.use(createSocketAuth(db, secret, () => now));
    server.on("connection", createRoomManager(options));
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    async function connect(candidate = false, i = 0) {
        const row = rows[i];
        const auth = { organizationId: row.organizationId, interviewId: row._id,
            ...(candidate ? { accessToken: keys[i].roomKey } :
                { jwt: jwt.sign({ userId: row.interviewerId }, secret, { expiresIn: 60 }) }) };
        const s = io("http://127.0.0.1:" + http.address().port, {
            auth, forceNew: true, transports: ["websocket"], reconnection: false
        });
        clients.push(s);
        await wait(s, "connect");
        return s;
    }
    const size = i => server.sockets.adapter.rooms.get("interview:" + rows[i]._id)?.size ?? 0;
    return { rows, keys, connect, size, advance: ms => { now += ms; } };
}

test("authenticated join uses the private Socket.IO room and sanitized roster", async t => {
    const { connect, size } = await setup(t);
    const a = await connect();
    const confirmation = wait(a, "room:joined");
    assert.deepEqual(await join(a), [{ role: "interviewer", id: id(6) }]);
    assert.equal((await confirmation).interviewId, id(1));
    assert.equal(size(0), 1);
    assert.deepEqual(await list(a), [{ role: "interviewer", id: id(6) }]);
});

test("reject client-selected rooms, spoofed identities and nonmember roster access", async t => {
    const { connect, size } = await setup(t);
    const s = await connect();
    for (const payload of [{ interviewId: id(2) }, { role: "candidate" }, "interview:" + id(2)]) {
        assert.equal((await request(s, "room:join", "room:error", payload)).code, "INVALID");
    }
    assert.equal((await request(s, "room:participants", "room:error")).code, "DENIED");
    assert.equal(size(0) + size(1), 0);
});

test("simultaneous rooms isolate rosters and notifications", async t => {
    const { connect, size } = await setup(t);
    const a = await connect(), b = await connect(false, 1);
    await Promise.all([join(a), join(b)]);
    const events = [];
    b.on("participant:joined", p => events.push(p));
    const c = await connect(true);
    await join(c);
    assert.deepEqual(await list(b), [{ id: id(7), role: "interviewer" }]);
    assert.deepEqual(events, []);
    assert.equal(size(0), 2);
    assert.equal(size(1), 1);
});

test("duplicate join and concurrent tabs notify once, only final leave removes participant", async t => {
    const { connect, size } = await setup(t);
    const a = await connect(), b = await connect(true), c = await connect(true);
    await join(a);
    const events = [];
    a.on("participant:joined", () => events.push("join"));
    a.on("participant:left", () => events.push("leave"));
    await Promise.all([join(b), join(c)]);
    await join(b);
    assert.equal(size(0), 3);
    b.emit("room:leave");
    await request(b, "room:participants", "room:error");
    assert.equal((await list(a)).length, 2);
    assert.deepEqual(events, ["join"]);
    const left = wait(a, "participant:left");
    c.emit("room:leave");
    assert.deepEqual(await left, { role: "candidate", id: id(4) });
    assert.deepEqual(events, ["join", "leave"]);
    assert.equal(size(0), 1);
    assert.equal((await join(c)).length, 2);
});

test("disconnect removes membership and emits the remaining roster", async t => {
    const { connect, size } = await setup(t);
    const a = await connect(), b = await connect(true);
    await join(a);
    const updated = wait(a, "room:participants");
    await join(b);
    await updated;
    const left = wait(a, "participant:left"), roster = wait(a, "room:participants");
    b.disconnect();
    assert.equal((await left).role, "candidate");
    assert.deepEqual(await roster, [{ role: "interviewer", id: id(6) }]);
    assert.equal(size(0), 1);
});

test("completed and cancelled interviews are denied after successful handshake", async t => {
    const { connect, rows, size } = await setup(t);
    const a = await connect();
    for (const status of ["completed", "cancelled"]) {
        rows[0].status = status;
        assert.equal((await request(a, "room:join", "room:error")).code, "DENIED");
    }
    assert.equal(size(0), 0);
});

test("rotation, assignment changes and time restrictions are rechecked at join", async t => {
    const { connect, keys, rows, advance, size } = await setup(t);
    const a = await connect(), b = await connect(true);
    keys[0] = issueKey();
    assert.equal((await request(b, "room:join", "room:error")).code, "DENIED");
    rows[0].interviewerId = id(99);
    assert.equal((await request(a, "room:join", "room:error")).code, "DENIED");
    rows[0].interviewerId = id(6);
    const c = await connect(true);
    advance(-601000);
    assert.equal((await request(c, "room:join", "room:error")).code, "DENIED");
    advance(662000);
    assert.equal((await request(a, "room:join", "room:error")).code, "DENIED");
    advance(900000);
    assert.equal((await request(c, "room:join", "room:error")).code, "DENIED");
    assert.equal(size(0), 0);
});

const presence = socket => request(socket, "room:presence", "room:presence");

test("online presence exposes timestamps without private socket IDs", async t => {
    const { connect } = await setup(t);
    const a = await connect();
    await join(a);
    const [p] = await presence(a);
    assert.equal(p.state, "online");
    assert.equal(p.disconnectedAt, null);
    assert.ok(Number.isInteger(p.lastActivityAt));
    assert.deepEqual(Object.keys(p).sort(), ["disconnectedAt", "id", "lastActivityAt", "role", "state"]);
});

test("transport loss and authenticated reconnect restore membership once", async t => {
    const { connect, size } = await setup(t, { graceMs: 1000 });
    const a = await connect(), b = await connect(true);
    await join(a);
    await join(b);
    const events = [];
    for (const name of ["joined", "disconnected", "reconnected", "left"]) {
        a.on("participant:" + name, () => events.push(name));
    }
    // Drain the initial join notification before measuring the reconnect.
    await list(a);
    events.length = 0;
    const lost = wait(a, "participant:disconnected");
    b.io.engine.close();
    await lost;
    const away = (await presence(a)).find(p => p.role === "candidate");
    assert.equal(away.state, "disconnected");
    assert.ok(away.disconnectedAt);
    const restored = wait(a, "participant:reconnected");
    b.connect();
    await restored;
    await join(b);
    assert.equal(size(0), 2);
    assert.deepEqual(events, ["disconnected", "reconnected"]);
    assert.equal((await presence(a)).filter(p => p.state === "online").length, 2);
});

test("last unexpected disconnect expires once after grace, other tabs keep presence online", async t => {
    const { connect } = await setup(t, { graceMs: 100 });
    const a = await connect(), b = await connect(true), c = await connect(true);
    await join(a);
    await join(b);
    await join(c);
    const events = [];
    a.on("participant:disconnected", () => events.push("away"));
    a.on("participant:left", () => events.push("left"));
    const closed = wait(b, "disconnect");
    b.io.engine.close();
    await closed;
    assert.equal((await presence(a)).filter(p => p.state === "online").length, 2);
    const left = wait(a, "participant:left");
    c.io.engine.close();
    await left;
    assert.deepEqual(events, ["away", "left"]);
    assert.equal((await presence(a)).length, 1);
});

test("rotated room key prevents reconnection even inside grace", async t => {
    const { connect, keys, size } = await setup(t);
    const a = await connect(), b = await connect(true);
    await join(a);
    await join(b);
    const away = wait(a, "participant:disconnected");
    b.io.engine.close();
    await away;
    keys[0] = issueKey();
    const denied = wait(b, "connect_error");
    b.connect();
    assert.equal((await denied).message, "Authentication failed");
    assert.equal(size(0), 1);
});

test("Redis outage fails closed and never bypasses authorization", async t => {
    const { RedisPresenceStorage } = require("../src/sockets/redis.presence");
    let reads = 0;
    const storage = new RedisPresenceStorage({
        async get() { reads++; throw Error("private Redis details"); }
    });
    const { connect, rows, size } = await setup(t, { storage });
    const a = await connect();
    assert.deepEqual(await request(a, "room:join", "room:error"), { code: "UNAVAILABLE" });
    assert.equal(size(0), 0);
    rows[0].status = "cancelled";
    assert.deepEqual(await request(a, "room:join", "room:error"), { code: "DENIED" });
    assert.equal(reads, 1);
});
