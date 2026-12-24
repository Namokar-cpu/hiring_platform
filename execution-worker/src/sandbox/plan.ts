import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Program } from "./sandbox.interface";
import { containerLimits, image } from "../config/execution-policy";

const nodeGuest = readFileSync(join(__dirname, "guest.cjs"), "utf8");
const pythonGuest = readFileSync(join(__dirname, "guest.py"), "utf8");

// Only fixed commands go into the shell. Source and arguments travel via stdin.
const compiled = {
    c: { image: "gcc:14-bookworm", file: "main.c", compile: "gcc -std=c17 main.c -o solution -lm", run: "./solution" },
    cpp: { image: "gcc:14-bookworm", file: "main.cpp", compile: "g++ -std=c++20 main.cpp -o solution", run: "./solution" },
    java: {
        image: "eclipse-temurin:21-jdk-jammy", file: "Main.java",
        compile: "javac -J-Xmx128m -J-XX:+UseSerialGC -proc:none Main.java",
        run: "java -Xmx96m -XX:+UseSerialGC -XX:-UsePerfData Main"
    }
};

export function plan(program: Program) {
    const { language, source, args } = program;
    if (language === "typescript" || language === "javascript") {
        return { command: [...containerLimits, image, "timeout", "-s", "KILL", "4s",
            "node", "--max-old-space-size=96", "-e", nodeGuest], input: JSON.stringify(program) };
    }
    if (language === "python") {
        return { command: [...containerLimits, "python:3.12-slim", "timeout", "-s", "KILL", "4s",
            "python3", "-I", "-B", "-c", pythonGuest], input: JSON.stringify(program) };
    }
    if (!Object.hasOwn(compiled, language)) throw new Error("Unsupported execution language");
    const target = compiled[language];
    const script = [
        "set -eu",
        "export TMPDIR=/tmp HOME=/tmp",
        "IFS= read -r encoded",
        "printf '%s' \"$encoded\" | base64 -d > " + target.file,
        "cat > input.json",
        "echo ready",
        "timeout -s KILL 10s " + target.compile + " </dev/null >/dev/null",
        "exec timeout -s KILL 4s " + target.run + " < input.json"
    ].join("\n");
    return {
        command: [...containerLimits, "--tmpfs", "/tmp:rw,exec,nosuid,nodev,size=32m,mode=1777",
            "--workdir=/tmp", target.image, "sh", "-c", script],
        input: Buffer.from(source).toString("base64") + "\n" + JSON.stringify(args) + "\n"
    };
}
