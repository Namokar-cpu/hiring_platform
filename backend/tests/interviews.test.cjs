const test = require("node:test");
const assert = require("node:assert/strict");
const { timing, windowFor, canEnter, digest, issueKey, keyBody } =
    require("../src/modules/interviews/interview.logic");

test("equivalent time zones reserve the same slots", () => {
    const a = windowFor(timing.parse({ startsAt: "2030-02-01T15:00:00+05:30", durationMinutes: 45 }), 0);
    const b = windowFor(timing.parse({ startsAt: "2030-02-01T09:30:00Z", durationMinutes: 45 }), 0);
    assert.deepEqual(a, b);
    assert.equal(a.slots.length, 3);
    assert.equal(a.endsAt.toISOString(), "2030-02-01T10:15:00.000Z");
    assert.equal(canEnter(a.startsAt, a.endsAt, +a.startsAt - 600001), false);
    assert.equal(canEnter(a.startsAt, a.endsAt, +a.startsAt - 600000), true);
    assert.equal(canEnter(a.startsAt, a.endsAt, +a.endsAt), false);
});

test("reject past and unaligned starts and non-quarter durations", () => {
    const startsAt = "2030-02-01T09:30:00Z";
    assert.throws(() => windowFor({ startsAt, durationMinutes: 30 }, Date.parse(startsAt)));
    assert.throws(() => windowFor({ startsAt: "2030-02-01T09:31:00Z", durationMinutes: 30 }, 0));
    assert.equal(timing.safeParse({ startsAt, durationMinutes: 20 }).success, false);
});

test("new keys are independent and match their stored digests", () => {
    const a = issueKey(), b = issueKey();
    keyBody.parse({ roomKey: a.roomKey });
    assert.equal(digest(a.roomKey), a.roomKeyHash);
    assert.notEqual(a.roomKeyHash, b.roomKeyHash);
});

test("an assigned interviewer can read only their own schedule", async t => {
    const express = require("express");
    const { createInterviewRoutes } = require("../src/modules/interviews/interview.routes");
    const org = "a".repeat(24), user = "b".repeat(24);
    const store = { activeRole: async () => "interviewer",
        list: async scope => {
            assert.deepEqual(scope, { organizationId: org, interviewerId: user });
            return [];
        }
    };
    const app = express();
    app.use((req,res,next) => { req.user = { userId:user }; next(); });
    app.use("/:organizationId/interviews", createInterviewRoutes(store).interviews);
    const server = app.listen(0,"127.0.0.1");
    t.after(() => server.close());
    await new Promise(resolve=>server.once("listening",resolve));
    const url = "http://127.0.0.1:"+server.address().port+"/"+org+"/interviews";
    assert.equal((await fetch(url)).status,200);
    assert.equal((await fetch(url,{method:"POST"})).status,403);
});

test("rotation invalidates the original key during the entry window", async t => {
    const express = require("express");
    const { createInterviewRoutes } = require("../src/modules/interviews/interview.routes");
    const org = "a".repeat(24), user = "b".repeat(24), id = "c".repeat(24);
    const start = Date.parse("2030-02-01T09:30:00Z");
    let hash, row, now = start - 300000;
    const store = {
        activeRole: async () => "owner",
        participants: async () => ({ orgActive:true, candidateActive:true, interviewerActive:true,
            interviewerRole:"interviewer", candidateStatus:"shortlisted", jobId:"d".repeat(24), jobStatus:"published" }),
        insert: async ({ roomKeyHash,...data }) => {
            hash = roomKeyHash;
            return row = { ...data, _id:id, revision:0 };
        },
        get: async () => row,
        byHash: async value => value === hash ? row : null,
        change: async (_, __, revision, change) => {
            assert.equal(revision,row.revision);
            hash = change.roomKeyHash;
            return row = { ...row, status:change.status ?? row.status, revision:revision+1 };
        }
    };
    const {interviews,rooms} = createInterviewRoutes(store,()=>now);
    const app = express();
    app.use(express.json());
    app.use("/rooms",rooms);
    app.use("/:organizationId/interviews",(req,res,next)=>{req.user={userId:user};next();}, interviews);
    const server = app.listen(0,"127.0.0.1");
    t.after(()=>server.close());
    await new Promise(resolve=>server.once("listening",resolve));
    async function send(path,body,status,method="POST"){
        const res=await fetch("http://127.0.0.1:"+server.address().port+path,{
            method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
        });
        assert.equal(res.status,status);
        return res.json();
    }
    const path="/"+org+"/interviews";
    const first=await send(path,{candidateId:"e".repeat(24),interviewerId:user,
        startsAt:new Date(start).toISOString(),durationMinutes:30},201);
    assert.equal(hash,digest(first.roomKey));
    const verify=(roomKey,status)=>send("/rooms/verify",{roomKey},status);
    await verify(first.roomKey,200);
    const second=await send(path+"/"+id+"/rotate-key",{},200,"PATCH");
    await verify(first.roomKey,404);
    await verify(second.roomKey,200);
    now=start+1000;
    await send(path+"/"+id+"/complete",{},200,"PATCH");
    await verify(second.roomKey,404);
});