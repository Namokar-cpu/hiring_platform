const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { Server } = require("socket.io");
const { io } = require("socket.io-client");
const jwt = require("jsonwebtoken");
const { createSocketAuth } = require("../src/sockets/socket.auth");
const { issueKey } = require("../src/modules/interviews/interview.logic");

async function setup(t) {
    const http = createServer();
    const server = new Server(http);
    t.after(() => new Promise(resolve => server.close(resolve)));
    const secret = randomBytes(32).toString("hex");
    const now = Date.now();
    const key = issueKey();
    const scope = { organizationId: "a".repeat(24), interviewId: "b".repeat(24) };
    const row = {
        organizationId: scope.organizationId, _id: scope.interviewId,
        interviewerId: "c".repeat(24), candidateId: "d".repeat(24), jobId: "e".repeat(24),
        startsAt: new Date(now), endsAt: new Date(now + 900000), status: "scheduled"
    };
    const participants = {
        orgActive: true, candidateActive: true, candidateStatus: "shortlisted",
        jobId: row.jobId, jobStatus: "published", interviewerActive: true, interviewerRole: "interviewer"
    };
    const db = {
        async get(filter, id) {
            return filter.organizationId === row.organizationId && filter.interviewerId === row.interviewerId &&
                id === row._id ? row : null;
        },
        async byHash(hash) { return hash === key.roomKeyHash ? row : null; },
        async participants() { return participants; }
    };
    const sign = (userId = row.interviewerId, expiresIn = 60) => jwt.sign({ userId }, secret, { expiresIn });
    const interviewer = { ...scope, jwt: sign() };
    const candidate = { ...scope, accessToken: key.roomKey };
    const connected = [];
    server.use(createSocketAuth(db, secret, () => now));
    server.on("connection", socket => connected.push({ data: socket.data, auth: socket.handshake.auth }));
    http.listen(0, "127.0.0.1");
    await once(http, "listening");

    async function connect(auth) {
        const client = io("http://127.0.0.1:" + http.address().port, {
            auth, forceNew: true, reconnection: false, transports: ["websocket"], timeout: 5000
        });
        try {
            return await new Promise(resolve => {
                client.once("connect", () => resolve("connected"));
                client.once("connect_error", err => resolve(err.message));
            });
        } finally {
            client.disconnect();
        }
    }
    async function reject(auth) {
        const count = connected.length;
        assert.equal(await connect(auth), "Authentication failed");
        assert.equal(connected.length, count);
    }
    return { connect, reject, connected, scope, interviewer, candidate, row, participants, now, sign, db };
}

test("actual Socket.IO handshakes store only verified interviewer and candidate data", async t => {
    const { connect, connected, scope, interviewer, candidate, row } = await setup(t);
    assert.equal(await connect(interviewer), "connected");
    assert.equal(await connect(candidate), "connected");
    assert.deepEqual(connected, [
        { data: { ...scope, participant: { role: "interviewer", id: row.interviewerId } }, auth: {} },
        { data: { ...scope, participant: { role: "candidate", id: row.candidateId } }, auth: {} }
    ]);
});

test("missing, mixed, forged and expired credentials never reach connection", async t => {
    const { reject, scope, interviewer, candidate, sign, row } = await setup(t);
    for (const auth of [undefined, scope, { ...candidate, ...interviewer }, { ...candidate, role: "interviewer" },
        { ...scope, jwt: sign(row.interviewerId, -60) }, { ...scope, jwt: "invalid" },
        { ...scope, jwt: jwt.sign({ userId: row.interviewerId }, randomBytes(32)) },
        { ...scope, accessToken: issueKey().roomKey }]) await reject(auth);
});

test("assignment, account, membership, organization and interview scope are enforced", async t => {
    const { reject, scope, interviewer, candidate, sign, participants } = await setup(t);
    await reject({ ...scope, jwt: sign("f".repeat(24)) });
    await reject({ ...candidate, interviewId: "f".repeat(24) });
    await reject({ ...candidate, organizationId: "f".repeat(24) });
    await reject({ ...interviewer, organizationId: "f".repeat(24) });
    participants.interviewerActive = false;
    await reject(interviewer);
    participants.interviewerActive = true;
    participants.interviewerRole = "owner";
    await reject(interviewer);
    participants.interviewerRole = "interviewer";
    participants.candidateActive = false;
    await reject(candidate);
});

test("entry window, closure and repository failures reject without leaking details", async t => {
    const { reject, candidate, row, now, db } = await setup(t);
    row.startsAt = new Date(now + 600001);
    await reject(candidate);
    row.startsAt = new Date(now - 900000);
    row.endsAt = new Date(now);
    await reject(candidate);
    row.endsAt = new Date(now + 900000);
    row.status = "cancelled";
    await reject(candidate);
    row.status = "completed";
    await reject(candidate);
    db.byHash = async () => { throw Error("private database error"); };
    await reject(candidate);
});
