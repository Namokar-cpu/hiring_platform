import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { plan } from "./plan";
import { outputLimit } from "../config/execution-policy";
import type { Sandbox } from "./sandbox.interface";


export const runContainer: Sandbox = program => new Promise((resolve, reject) => {
    const name = "skillproof-" + randomUUID();
    const { command, input } = plan(program);
    const child = spawn("docker", [
        "run", "--pull=never", "--rm", "--name", name, "-i", ...command
    ], { windowsHide: true });
    const chunks: Buffer[] = [];
    let bytes = 0;
    let overflow = false;
    let timedOut = false;
    let inputFailed = false;
    const stop = () => {
        child.kill();
        execFile("docker", ["rm", "-f", name], { windowsHide: true, timeout: 5000 }, () => {});
    };
    const watchdog = setTimeout(() => {
        timedOut = true;
        stop();
    }, 20000);
    child.stdin.on("error", () => { inputFailed = true; });
    child.stderr.resume();
    child.stdout.on("data", (buffer: Buffer) => {
        if (overflow) return;
        bytes += buffer.length;
        if (bytes > outputLimit) {
            overflow = true;
            stop();
        } else {
            chunks.push(buffer);
        }
    });
    child.once("error", () => {
        clearTimeout(watchdog);
        reject(new Error("Docker command unavailable"));
    });
    child.once("close", code => {
        clearTimeout(watchdog);
        if (overflow) return resolve({ ok: false });
        const output = Buffer.concat(chunks).toString("utf8");
        if (!output.startsWith("ready\n") || timedOut || inputFailed || code === null) {
            return reject(new Error("Container execution unavailable"));
        }
        if (code !== 0) return resolve({ ok: false });
        try {
            resolve({ ok: true, value: JSON.parse(output.slice(6)) });
        } catch {
            resolve({ ok: false });
        }
    });
    child.stdin.end(input);
});
