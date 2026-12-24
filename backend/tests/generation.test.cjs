const test = require("node:test");
const assert = require("node:assert/strict");
const { generateAssessmentSchema } = require("../src/modules/assessments/assessment.validation");
const { generateAssessment } = require("../src/modules/assessments/generation.service");
const mongoose = require("mongoose");
const { Job, Question, TestCase, Assessment } = mongoose.models;
const oid = () => new mongoose.Types.ObjectId();
const org = oid(), user = oid(), jobId = oid(), mcq = oid(), coding = oid();
const base = { jobId: String(jobId), difficulty: "beginner", durationMinutes: 30 };
test("generator requires 1 to 100 questions and rejects manual sections", () => {
    for (const fields of [{}, {mcqCount:101}, {mcqCount:100,codingCount:1}, {codingCount:-1}, {mcqCount:1,sections:[]}]) {
        assert.equal(generateAssessmentSchema.safeParse({...base,...fields}).success,false);
    }
    assert.equal(generateAssessmentSchema.parse({...base,mcqCount:100}).codingCount,0);
});
test("generator checks job, matches and case readiness before its only write", async t => {
    let status = "closed", valid = false, writes = 0;
    const call = fields => generateAssessment(String(org),String(user),generateAssessmentSchema.parse({
        ...base, mcqCount:1, codingCount:1, ...fields
    }));
    t.mock.method(Job.collection,"findOne",async q => q.organizationId.equals(org) && q._id.equals(jobId)
        ? {_id:jobId,status,title:"Intern",requiredSkills:["JavaScript"]} : null);
    t.mock.method(Question.collection,"aggregate",(pipeline,options)=>{
        const match=pipeline[0].$match;
        assert.ok(match.organizationId.equals(org));
        assert.equal(match.status,"active");
        assert.equal(match.difficulty,"beginner");
        assert.equal(options.collation.strength,2);
        if(match.type==="coding"){
            assert.ok(pipeline[2].$lookup.pipeline[0].$match.organizationId.equals(org));
            assert.deepEqual(pipeline[3].$match["cases._id"].$all,["public","hidden"]);
        }
        return {toArray:async()=>match.skills.$in[0].toLowerCase()==="javascript"
            ? [{_id:match.type==="mcq"?mcq:coding}] : []};
    });
    t.mock.method(Question.collection,"findOne",async q=>q._id.equals(mcq)
        ? {_id:mcq,type:"mcq",marks:5,mcq:{options:["4","5"],correctOptionIndex:1}}
        : {_id:coding,type:"coding",marks:10,coding:{language:"javascript"}});
    t.mock.method(TestCase.collection,"find",()=>({toArray:async()=>
        (valid?["public","hidden"]:["public"]).map((visibility,order)=>({visibility,order,input:"[2,3]",expectedOutput:"5"}))}));
    t.mock.method(Assessment.collection,"insertOne",async doc=>{writes++;return {insertedId:doc._id}});
    await assert.rejects(call({jobId:String(oid())}),{statusCode:404});
    await assert.rejects(call({}),{statusCode:409});
    status="published";
    await assert.rejects(call({skills:["Rust"]}),/Insufficient/);
    await assert.rejects(call({mcqCount:2}),/1\/2/);
    await assert.rejects(call({}),/hidden/);
    assert.equal(writes,0);
    valid=true;
    const draft=await call({});
    assert.equal(draft.source,"question-bank");
    assert.equal(draft.status,"draft");
    assert.equal(draft.title,"Intern assessment");
    assert.equal(draft.totalMarks,15);
    assert.deepEqual(draft.sections.map(s=>s.questionIds.map(String)),[[String(mcq)],[String(coding)]]);
    const only=await call({mcqCount:0,skills:["javascript"]});
    assert.equal(only.sections[0].order,0);
    assert.equal(only.totalMarks,10);
    assert.equal(writes,2);
});
