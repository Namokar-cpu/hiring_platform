const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const { createRoomHandlers } = require("../src/modules/interviews/room.handlers");
const { MemoryRoomStore } = require("../src/modules/interviews/room.store");
const { issueKey } = require("../src/modules/interviews/interview.logic");
const { chatMessageSchema } = require("../src/modules/interviews/chat.model");

const id = n => n.toString(16).padStart(24, "0");
const secret = "room-test-only";
const start = Date.parse("2030-01-01T10:00:00Z");
const sign = (userId, exp = start / 1000 + 3600) => jwt.sign({ userId, exp }, secret);
const message = (text = "hello") => ({ text, clientMessageId: randomUUID() });

function fixture() {
    let now = start;
    const rows = [1, 2].map(n => ({
        organizationId: id(10), _id: id(n), interviewerId: id(20 + n),
        candidateId: id(30 + n), jobId: id(40), status: "scheduled", revision: 0,
        startsAt: new Date(start), endsAt: new Date(start + 1800000)
    }));
    const keys = rows.map(() => issueKey());
    const eligibility = { orgActive: true, candidateActive: true, candidateStatus: "shortlisted",
        jobId: id(40), jobStatus: "published", interviewerRole: "interviewer", interviewerActive: true };
    const interviews = {
        async get(scope, interview) {
            return rows.find(r => r._id === interview && r.organizationId === scope.organizationId &&
                r.interviewerId === scope.interviewerId) ?? null;
        },
        async byHash(hash) {
            return rows[keys.findIndex(k => k.roomKeyHash === hash)] ?? null;
        },
        async participants() { return eligibility; },
        async change(org, interview, revision, change) {
            const r = rows.find(row => row.organizationId === org && row._id === interview &&
                row.revision === revision && row.status === "scheduled");
            if (!r || change.roomKeyHash !== null) return null;
            keys[rows.indexOf(r)] = {};
            r.status = change.status;
            r.revision++;
            return r;
        }
    };
    const messages = [];
    const scoped = (room, m) => room.organizationId === m.organizationId && room.interviewId === m.interviewId;
    const chat = {
        async insert(room, sender, clientMessageId, text) {
            if (messages.some(m => scoped(room, m) && m.id === sender.id && m.clientMessageId === clientMessageId)) return null;
            const saved = { ...room, ...sender, clientMessageId, text, messageId: id(messages.length + 1),
                createdAt: new Date(now).toISOString(), internal: "hidden" };
            messages.unshift(saved);
            return saved;
        },
        async history(room, before, limit) {
            return messages.filter(m => scoped(room, m) && (!before || m.messageId < before)).slice(0, limit);
        }
    };
    const register = createRoomHandlers({ interviews, rooms: new MemoryRoomStore(), chat,
        jwtSecret: secret, clock: () => now, graceMs: 50 });
    function socket() {
        const handlers = {}, events = [];
        register({
            on(name, fn) { handlers[name] = fn; },
            onDisconnect(fn) { handlers.disconnect = fn; },
            emit(name, data) { events.push({ name, data }); }
        });
        return {
            events,
            all: name => events.filter(e => e.name === name).map(e => e.data),
            async send(event, data = {}) {
                const index = events.length;
                await handlers[event](data);
                return events.slice(index).at(-1)?.data;
            }
        };
    }
    const auth = (candidate = false, n = 0) => ({
        organizationId: rows[n].organizationId, interviewId: rows[n]._id,
        ...(candidate ? { accessToken: keys[n].roomKey } : { jwt: sign(rows[n].interviewerId) })
    });
    async function joined(candidate = false, n = 0) {
        const s = socket();
        const reply = await s.send("room:join", auth(candidate, n));
        assert.equal(reply.self?.role, candidate ? "candidate" : "interviewer");
        return s;
    }
    return { socket, auth, joined, eligibility, rows, keys, interviews, messages, chat, set: t => now = t };
}

test("room authentication rejects malformed, expired, unassigned and cross-scope credentials", async () => {
    const { socket, auth } = fixture();
    const s = socket();
    for (const data of [
        { ...auth(), jwt: "invalid" }, { ...auth(), jwt: sign(id(21), start / 1000) },
        { ...auth(), jwt: sign(id(22)) }, { ...auth(), organizationId: id(9) },
        { ...auth(true), organizationId: id(9) }, { ...auth(true), interviewId: id(2) },
        { ...auth(true), accessToken: issueKey().roomKey }
    ]) assert.equal((await s.send("room:join", data)).code, "DENIED");
    for (const data of [{}, { ...auth(), role: "owner" }, { ...auth(), ...auth(true) }]) {
        assert.equal((await s.send("room:join", data)).code, "INVALID");
    }
    assert.equal((await s.send("chat:send", message())).code, "DENIED");
});

test("Phase 17 eligibility, joining window and closed statuses", async () => {
    const { set, auth, socket, eligibility, rows } = fixture();
    const attempt = () => socket().send("room:join", auth(true));
    set(start - 600001);
    assert.equal((await attempt()).code, "DENIED");
    set(start - 600000);
    assert.equal((await attempt()).self.role, "candidate");
    set(start + 1800000);
    assert.equal((await attempt()).code, "DENIED");
    set(start);
    for (const [field, value] of Object.entries({ orgActive: false, candidateActive: false,
        interviewerActive: false, interviewerRole: "owner", jobId: id(9), candidateStatus: "rejected", jobStatus: "closed" })) {
        const original = eligibility[field];
        eligibility[field] = value;
        assert.equal((await attempt()).code, "DENIED");
        eligibility[field] = original;
    }
    for (const status of ["cancelled", "completed"]) {
        rows[0].status = status;
        assert.equal((await attempt()).code, "DENIED");
    }
});

test("room isolation, sender identity, chat validation, deduplication and cursor pagination", async () => {
    const { joined, auth, messages } = fixture();
    const a = await joined(), b = await joined(true), other = await joined(true, 1);
    assert.equal((await a.send("room:join", auth(false, 1))).code, "CONFLICT");
    for (const data of [message(" "), message("x".repeat(2001)), { ...message(), id: id(2) },
        { ...message(), room: "other" }, { text: "hi" }]) {
        assert.equal((await b.send("chat:send", data)).code, "INVALID");
    }
    const first = message(" hello ");
    await b.send("chat:send", first);
    assert.equal((await b.send("chat:send", first)).code, "CONFLICT");
    assert.equal(messages.length, 1);
    assert.equal(a.all("chat:message")[0].id, id(31));
    assert.equal(a.all("chat:message")[0].text, "hello");
    assert.equal(other.all("chat:message").length, 0);
    await a.send("chat:send", message("next"));
    assert.equal((await a.send("chat:history", { limit: 51 })).code, "INVALID");
    const page = await b.send("chat:history", { limit: 1 });
    assert.equal(page.messages[0].text, "next");
    assert.equal((await b.send("chat:history", { before: page.next })).messages[0].text, "hello");
    assert.deepEqual((await other.send("chat:history")).messages, []);
    assert.doesNotMatch(JSON.stringify([a.events, b.events]), /internal|accessToken|jwt|roomKey|organizationId/);
    assert.ok(chatMessageSchema.indexes().some(([fields, opts]) => opts.unique && fields.clientMessageId));
});

test("rate limits follow sender across connections and reset after ten seconds", async () => {
    const { joined, set } = fixture();
    const a = await joined(), b = await joined();
    for (let i = 0; i < 10; i++) assert.ok((await a.send("chat:send", message())).messageId);
    assert.equal((await b.send("chat:send", message())).code, "RATE_LIMIT");
    set(start + 10000);
    assert.ok((await b.send("chat:send", message())).messageId);
});

test("last disconnect, grace, reconnection, stale timer, explicit leave and expiry", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { joined, set } = fixture();
    const a = await joined(), b = await joined(true), c = await joined(true);
    assert.equal(a.all("participant:joined").length, 2);
    await b.send("disconnect");
    assert.equal(a.all("participant:disconnected").length, 0);
    await c.send("disconnect");
    assert.equal(a.all("participant:disconnected").length, 1);
    const d = await joined(true);
    assert.equal(a.all("participant:reconnected").length, 1);
    set(start + 51);
    t.mock.timers.tick(51);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(a.all("participant:left").length, 0);
    await d.send("room:leave");
    assert.equal(a.all("participant:left").length, 1);
    assert.equal((await d.send("chat:history")).code, "DENIED");
    const e = await joined(true);
    await e.send("disconnect");
    set(start + 102);
    t.mock.timers.tick(51);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(a.all("participant:left").length, 2);
});

test("key rotation and revoked membership stop delivery and protected actions", async () => {
    const { joined, eligibility, keys } = fixture();
    const a = await joined(), b = await joined(true);
    keys[0] = issueKey();
    await a.send("chat:send", message());
    assert.equal(b.all("chat:message").length, 0);
    assert.equal((await b.send("chat:history")).code, "DENIED");
    eligibility.interviewerRole = "recruiter";
    assert.equal((await a.send("interview:start")).code, "DENIED");
    assert.equal((await a.send("chat:send", message())).code, "DENIED");
});

test("only assigned interviewer can start once and complete with revision check", async () => {
    const { joined, set, rows, socket, auth, keys, interviews } = fixture();
    set(start - 1);
    const a = await joined(), b = await joined(true);
    assert.equal((await a.send("interview:start")).code, "CONFLICT");
    set(start);
    assert.equal((await a.send("interview:end")).code, "CONFLICT");
    assert.equal((await b.send("interview:start")).code, "DENIED");
    await a.send("interview:start");
    assert.equal(b.all("interview:start").length, 1);
    assert.equal((await a.send("interview:start")).code, "CONFLICT");
    assert.equal((await b.send("interview:end")).code, "DENIED");
    const change = interviews.change;
    interviews.change = async () => null;
    assert.equal((await a.send("interview:end")).code, "CONFLICT");
    interviews.change = change;
    await a.send("interview:end");
    assert.equal(rows[0].status, "completed");
    assert.equal(keys[0].roomKeyHash, undefined);
    assert.equal(b.all("interview:end").length, 1);
    assert.equal((await b.send("chat:send", message())).code, "DENIED");
    assert.equal((await socket().send("room:join", auth())).code, "DENIED");
});

test("storage failures emit sanitized errors and do not poison the queue", async () => {
    const { joined, chat } = fixture();
    const a = await joined();
    chat.insert = async () => { throw Error("sensitive database details"); };
    assert.deepEqual(await a.send("chat:send", message()), { code: "UNAVAILABLE" });
    assert.deepEqual((await a.send("chat:history")).messages, []);
});

test("JWT expiration and external cancellation revoke existing sessions", async () => {
    const { socket, auth, joined, set, rows } = fixture();
    const a = socket();
    await a.send("room:join", { ...auth(), jwt: sign(id(21), start / 1000 + 1) });
    const b = await joined(true);
    set(start + 1000);
    assert.equal((await a.send("chat:history")).code, "DENIED");
    rows[0].status = "cancelled";
    assert.equal((await b.send("chat:send", message())).code, "DENIED");
});

test("scheduled end cleans up idle sockets without a client event", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { joined, set } = fixture();
    const a = await joined();
    set(start + 1800000);
    t.mock.timers.tick(1800000);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(a.all("room:error"), [{ code: "DENIED" }]);
    assert.equal((await a.send("chat:history")).code, "DENIED");
});
