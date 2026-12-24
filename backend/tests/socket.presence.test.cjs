const test = require("node:test");
const assert = require("node:assert/strict");
const { InterviewPresence, MemoryPresenceStorage, presenceKey } = require("../src/sockets/socket.presence");
const { RedisPresenceStorage } = require("../src/sockets/redis.presence");

const data = { organizationId: "a".repeat(24), interviewId: "b".repeat(24),
    participant: { id: "c".repeat(24), role: "candidate" } };
const key = presenceKey(data);
const join = connection => ({ type: "join", connection, expiresAt: 100000 });
const drop = connection => ({ type: "disconnect", connection });

test("concurrent tab joins, duplicates and explicit leaves are atomic", async () => {
    const storage = new MemoryPresenceStorage();
    const store = new InterviewPresence(storage, undefined, () => 1000);
    const updates = await Promise.all(["one", "two", "one"].map(id => store.update(data, join(id))));
    assert.equal(updates.filter(u => u.event === "joined").length, 1);
    const saved = JSON.parse(await storage.read(key));
    assert.equal(saved.people.length, 1);
    assert.equal(saved.people[0].connections.length, 2);
    assert.equal((await store.update(data, { type: "leave", connection: "one" })).event, undefined);
    assert.equal((await store.update(data, { type: "leave", connection: "two" })).event, "left");
    assert.equal(await storage.read(key), null);
});

test("stale departure cannot remove a restored participant or a later disconnect", async () => {
    let now = 1000;
    const storage = new MemoryPresenceStorage();
    const store = new InterviewPresence(storage, undefined, () => now);
    await store.update(data, join("one"));
    const first = await store.update(data, drop("one"));
    assert.equal(first.departure.deadline, 31000);
    const old = { type: "expire", token: first.departure.token };
    assert.equal((await store.update(data, old)).people[0].state, "disconnected");
    now = 2000;
    assert.equal((await store.update(data, join("two"))).event, "reconnected");
    assert.equal((await store.update(data, old)).people[0].state, "online");
    const second = await store.update(data, drop("two"));
    now = 31000;
    assert.equal((await store.update(data, old)).people[0].state, "disconnected");
    now = 32000;
    assert.equal((await store.update(data, old)).people[0].state, "disconnected");
    const expire = { type: "expire", token: second.departure.token };
    assert.equal((await store.update(data, expire)).event, "left");
    assert.equal((await store.update(data, expire)).event, undefined);
    assert.equal(await storage.read(key), null);
});

test("Redis adapter scopes keys, retries conflicts, sets TTL and deletes empty roster", async () => {
    let saved = null, attempts = 0;
    const redis = new RedisPresenceStorage({
        async get(k) { assert.equal(k, key); return saved; },
        async eval(script, count, k, expected, value, ttl) {
            assert.equal(k, "interview:presence:v1:" + data.organizationId + ":" + data.interviewId);
            assert.equal(count, 1);
            assert.match(script, /"PX"/);
            assert.match(script, /"DEL"/);
            assert.ok(Number(ttl) > 0);
            if (++attempts === 1) return 0;
            assert.equal(expected, saved ?? "");
            saved = value || null;
            return 1;
        }
    });
    const store = new InterviewPresence(redis, 0, () => 1000);
    await store.update(data, join("a"));
    assert.equal(attempts, 2);
    assert.equal(JSON.parse(saved).people[0].state, "online");
    assert.equal((await store.update(data, drop("a"))).event, "left");
    assert.equal(saved, null);
});
