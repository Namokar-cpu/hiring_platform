// This entry point is sent to a fresh container for each test.
const { readFileSync } = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");
const { source, language, args } = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write("ready\n");
async function main() {
    const code = language === "typescript"
        ? stripTypeScriptTypes(source, { mode: "transform" }) : source;
    const solve = new Function('"use strict";\n' + code + '\nreturn solve;')();
    const result = await solve(...args);
    const output = JSON.stringify(result, (_, value) => {
        if (typeof value === "number" && !Number.isFinite(value)) throw new Error();
        return value;
    });
    if (output === undefined) throw new Error();
    process.stdout.write(output);
}
main().catch(() => process.exit(1));
