const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const jwt = require("jsonwebtoken");
const collection = require("./Phase17.postman_collection.json");
const { digest } = require("../src/modules/interviews/interview.logic");

const org = "a".repeat(24), otherOrg = "b".repeat(24), owner = "c".repeat(24);
const interviewer = "d".repeat(24), other = "e".repeat(24), candidate = "f".repeat(24);
const job = "1".repeat(24), second = "2".repeat(24);

function doubleDatabase(t) {
    const { Interview } = require("../src/modules/interviews/interview.model");
    const { Candidate } = require("../src/modules/candidates/candidate.model");
    const { Job } = require("../src/modules/jobs/job.model");
    const { User } = require("../src/modules/users/user.model");
    const { Membership } = require("../src/modules/organizations/membership.model");
    const { Organization } = require("../src/modules/organizations/organization.model");
    const matches = (row, filter) => Object.entries(filter).every(([k,v]) => String(row[k]) === String(v));
    const users = [owner, interviewer, other].map(_id => ({ _id, isActive: true }));
    const organizations = [org, otherOrg].map(_id => ({ _id, isActive: true }));
    const members = users.map(({ _id }) => ({ organizationId: org, userId: _id,
        role: _id === owner ? "owner" : "interviewer", isActive: true }));
    members.push({ ...members[0], organizationId: otherOrg });
    const jobs = [{ _id: job, organizationId: org, status: "published" }];
    for (const [model, rows] of [
        [Organization, organizations], [User, users], [Membership, members], [Job, jobs],
        [Candidate, [candidate, second].map(_id => ({ _id, organizationId: org,
            jobId: job, status: "shortlisted", isActive: true }))]
    ]) {
        t.mock.method(model, "findOne", async filter => rows.find(r => matches(r, filter)) ?? null);
    }
    t.mock.method(User, "findById", async id => users.find(u => u._id === id));
    const rows = [];
    const db = Interview.collection;
    const find = filter => rows.find(r => matches(r, filter));
    function checkSlots(doc) {
        if (doc.status !== "scheduled") return;
        for (const field of ["candidateId", "interviewerId"]) {
            if (rows.some(r => r.status === "scheduled" && !r._id.equals(doc._id)
                && r[field].equals(doc[field]) && r.slots.some(s => doc.slots.some(d => +d === +s)))) {
                throw Object.assign(new Error("Slot taken"), { code: 11000 });
            }
        }
    }
    t.mock.method(db, "insertOne", async doc => {
        checkSlots(doc);
        rows.push(doc);
        return { acknowledged: true, insertedId: doc._id };
    });
    t.mock.method(db, "findOne", async filter => find(filter) ?? null);
    t.mock.method(db, "find", (filter, options) => ({
        async toArray() {
            assert.deepEqual(options.sort, { startsAt: 1, _id: 1 });
            const skip = options.skip ?? 0;
            return rows.filter(r => matches(r, filter)).sort((a,b) => a.startsAt - b.startsAt)
                .slice(skip, skip + options.limit);
        }
    }));
    t.mock.method(db, "findOneAndUpdate", async (filter, update, options) => {
        assert.equal(options.returnDocument, "after");
        const row = find(filter);
        if (!row) return null;
        const next = { ...row, ...update.$set, __v: row.__v + update.$inc.__v };
        for (const key of Object.keys(update.$unset ?? {})) delete next[key];
        checkSlots(next);
        Object.assign(row, next);
        if (update.$unset?.roomKeyHash) delete row.roomKeyHash;
        return row;
    });
    return { rows, members, organizations, jobs };
}

test("Phase 17 mounted endpoints with MongoDB collection doubles", async t => {
    const now = Date.parse("2030-01-01T10:00:00Z");
    t.mock.timers.enable({ apis: ["Date"], now });
    const secret = "phase17-test-only";
    const config = require.resolve("../src/config/environment");
    const previous = require.cache[config];
    require.cache[config] = { loaded: true, exports: { ENV: { JWT_SECRET: secret } } };
    t.after(() => { if (previous) require.cache[config] = previous; else delete require.cache[config]; });
    const { rows, members, organizations, jobs } = doubleDatabase(t);
    const app = require("../src/app").default;
    const { interviewRepository: store } = require("../src/modules/interviews/interview.repository");
    const server = app.listen(0, "127.0.0.1");
    t.after(() => server.close());
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    const path = "/api/organizations/" + org + "/interviews";
    async function send(method, url, status, body, user = owner) {
        const headers = { "Content-Type": "application/json" };
        if (user) headers.Authorization = "Bearer " + jwt.sign({ userId: user }, secret);
        const res = await fetch(base + url, { method, headers, body: JSON.stringify(body) });
        const data = await res.json();
        assert.equal(res.status, status, method + " " + url + " returned " + res.status);
        assert.doesNotMatch(JSON.stringify(data), /"(roomKeyHash|__v|revision|slots|createdBy|email)"/);
        if (method === "GET" || !user || status >= 400) assert.ok(!("roomKey" in data));
        return data;
    }

    // Replay the collection's URLs, bodies and expected HTTP statuses without Postman.
    const vars = { baseUrl: "", organizationId: org, candidateId: candidate, interviewerId: interviewer,
        start: new Date(now + 86400000).toISOString(), later: new Date(now + 90000000).toISOString() };
    const render = value => value.replace(/{{(\w+)}}/g, (_, key) => vars[key]);
    for (const { request, event } of collection.item) {
        const script = event.find(e => e.listen === "test").script.exec.join("\n");
        const status = Number(script.match(/to\.have\.status\((\d+)\)/)[1]);
        const data = await send(request.method, render(request.url), status,
            request.body && JSON.parse(render(request.body.raw)), request.auth.type === "bearer" ? owner : null);
        if (data.roomKey) {
            assert.equal(data.roomKey.length, 43);
            assert.notEqual(data.roomKey, vars.key);
            vars.key = data.roomKey;
            vars.interviewId = data.interview._id;
            assert.equal(rows[0].roomKeyHash, digest(vars.key));
            assert.ok(!("roomKey" in rows[0]));
        }
        if (request.method === "GET" && request.url.endsWith("/interviews")) assert.equal(data.interviews.length, 1);
    }
    assert.equal(rows[0].status, "cancelled");
    assert.equal(rows[0].__v, 3);
    assert.ok(rows[0].cancelledAt && !("roomKeyHash" in rows[0]));
    assert.equal(rows[0].startsAt.toISOString(), vars.later);
    assert.equal(rows[0].slots.length, 2);

    const booking = { candidateId: candidate, interviewerId: interviewer,
        startsAt: new Date(now + 900000).toISOString(), durationMinutes: 30 };
    await send("GET", path, 401, undefined, null);
    await send("POST", path, 403, booking, interviewer);
    await send("POST", path.replace(org, otherOrg), 404, booking);
    jobs[0].organizationId = otherOrg;
    await send("POST", path, 404, booking);
    jobs[0].organizationId = org;
    await send("POST", path, 404, { ...booking, interviewerId: owner });
    const created = await send("POST", path, 201, booking);
    const id = created.interview._id;
    const url = path + "/" + id;
    assert.equal(created.interview.interviewerId, interviewer);
    assert.equal((await store.get({ organizationId: org }, id)).roomKeyHash, undefined);
    await send("GET", url, 200, undefined, interviewer);
    await send("GET", url, 404, undefined, other);
    await send("GET", url.replace(org, otherOrg), 404);
    await send("GET", url.replace(org, otherOrg), 403, undefined, interviewer);
    assert.deepEqual((await send("GET", path, 200, undefined, other)).interviews, []);
    assert.equal((await send("GET", path + "?page=2&limit=1", 200)).interviews[0]._id, vars.interviewId);
    const overlap = { ...booking, startsAt: new Date(now + 1800000).toISOString() };
    await send("POST", path, 409, { ...overlap, candidateId: second });
    await send("POST", path, 409, { ...overlap, interviewerId: other });
    const verify = (roomKey, status) => send("POST", "/api/rooms/verify", status, { roomKey }, null);
    t.mock.timers.setTime(now + 600000);
    await verify("bad", 400);
    await verify("x".repeat(43), 404);
    await verify(created.roomKey, 200);
    members[1].isActive = false;
    await verify(created.roomKey, 404);
    members[1].isActive = true;
    organizations[0].isActive = false;
    await verify(created.roomKey, 404);
    organizations[0].isActive = true;
    const rotated = await send("PATCH", url + "/rotate-key", 200, {});
    await verify(created.roomKey, 404);
    await verify(rotated.roomKey, 200);
    const cancel = { status: "cancelled", cancelledAt: new Date(), roomKeyHash: null };
    assert.equal(await store.change(org, id, 0, cancel), null);
    assert.equal(await store.change(otherOrg, id, 1, cancel), null);
    const moved = await send("PATCH", url + "/reschedule", 200,
        { startsAt: booking.startsAt, durationMinutes: 15 });
    await verify(rotated.roomKey, 404);
    await verify(moved.roomKey, 200);
    t.mock.timers.setTime(now + 1800000);
    await verify(moved.roomKey, 404);
    const done = await send("PATCH", url + "/complete", 200, {});
    assert.equal(done.interview.status, "completed");
    assert.ok(rows[1].completedAt && !("roomKeyHash" in rows[1]));
    assert.equal(await store.change(org, id, 3, cancel), null);
});
