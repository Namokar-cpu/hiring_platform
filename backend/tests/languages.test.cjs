const test = require("node:test");
const assert = require("node:assert/strict");
const { plan } = require("../../execution-worker/src/sandbox/plan");
const { runContainer } = require("../../execution-worker/src/sandbox/docker");
const { evaluate } = require("../../execution-worker/src/workers/execution.worker");
const { createQuestionSchema } = require("../src/modules/questions/question.validation");
const { checkAnswer } = require("../src/modules/attempts/attempt.service");

const examples = {
    javascript: "function solve(a,b){return a+b}",
    typescript: "function solve(a:number,b:number){return a+b}",
    python: "def solve(a,b): return a+b",
    java: 'public class Main { public static void main(String[] args) { java.util.Scanner s = new java.util.Scanner(System.in).useDelimiter("[^0-9-]+"); System.out.println(s.nextInt()+s.nextInt()); } }',
    c: '#include <stdio.h>\nint main(void){int a,b;if(scanf("[%d,%d]",&a,&b)!=2)return 1;printf("%d",a+b);}',
    cpp: '#include <iostream>\nint main(){char c; int a,b;std::cin>>c>>a>>c>>b;std::cout<<a+b;}'
};
const coding = { language: "javascript", inputFormat: "two integers", outputFormat: "sum",
    allowedLanguages: Object.keys(examples) };
const question = { type:"coding", title:"Add", statement:"Add two integers", difficulty:"beginner",
    skills:["math"], marks:5, coding };
const snapshot = {sections:[{questions:[{...question,questionId:"q",
    coding:{...coding,testCases:[{input:"[2,3]",expectedOutput:"5"}]}}]}]};

test("only published language choices may be used",async()=>{
    assert.ok(createQuestionSchema.safeParse(question).success);
    for(const allowedLanguages of [["ruby"],["python"],["javascript","javascript"]]){
        assert.equal(createQuestionSchema.safeParse({...question,coding:{...coding,allowedLanguages}}).success,false);
    }
    const legacy = structuredClone(snapshot);
    delete legacy.sections[0].questions[0].coding.allowedLanguages;
    assert.throws(()=>checkAnswer(legacy,"q","code","python"), /unavailable/);
    await assert.rejects(evaluate(legacy,new Map([["q","code"]]),assert.fail,new Map([["q","python"]])),/Invalid submitted/);
});
for(const [language,source] of Object.entries(examples)){
    const program = {language,source,args:[2,3]};
    test("Docker plan and scoring for "+language,async()=>{
        assert.equal(checkAnswer(snapshot,"q",source,language),language);
        const {command,input}=plan(program);
        assert.ok(command.includes("--network=none") && command.includes("--read-only"));
        assert.ok(!command.join(" ").includes(source));
        if(["c","cpp","java"].includes(language)){
            const [code,args]=input.split("\n");
            assert.equal(Buffer.from(code,"base64").toString(),source);
            assert.deepEqual(JSON.parse(args),program.args);
        }else assert.deepEqual(JSON.parse(input),program);
        const grade=await evaluate(snapshot,new Map([["q",source]]),async p=>{
            assert.deepEqual(p,program);
            return {ok:true,value:5};
        },new Map([["q",language]]));
        assert.equal(grade.percentage,100);
    });
    test("live Docker "+language,{skip:process.env.TEST_DOCKER_ALL!=="1"},async()=>{
        assert.deepEqual(await runContainer(program),{ok:true,value:5});
    });
}
