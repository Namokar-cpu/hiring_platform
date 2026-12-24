import { Queue, Worker, type Job } from "bullmq";
import { setTimeout as sleep } from "node:timers/promises";
import { ENV } from "../../backend/src/config/environment";
import { Attempt } from "../../backend/src/modules/attempts/attempt.model";
import { redisConnection } from "./config/redis";
import { runContainer } from "./sandbox/docker";
import { executeAttempt, pending } from "./workers/execution.worker";

type ExecutionJob = Job<{ attemptId: string }>;

async function main() {
    const connection = redisConnection(process.env.REDIS_URL);
    await Attempt.db.openUri(ENV.MONGO_URL);
    const name = "skillproof-execution";
    const queue = new Queue(name, { connection });
    const worker = new Worker<{ attemptId: string }>(name, async (job: ExecutionJob) => {
        await executeAttempt(job.data.attemptId, runContainer);
    }, { connection, concurrency: 1 });
    worker.on("failed", (job: ExecutionJob | undefined) => console.error("Execution failed for job", job?.id));
    worker.on("error", () => console.error("Execution worker connection error"));
    queue.on("error", () => console.error("Execution queue connection error"));

    let stopping = false;
    const stop = () => { stopping = true; };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    console.log("Watching for closed attempts with pending grades");
    while (!stopping) {
        try {
            const cursor = Attempt.find(pending).select("_id").lean().cursor();
            for await (const attempt of cursor) {
                if (stopping) break;
                const attemptId = String(attempt._id);
                await queue.add("grade", { attemptId }, {
                    jobId: attemptId, attempts: 3, backoff: { type: "exponential", delay: 5000 },
                    removeOnComplete: true, removeOnFail: true
                });
            }
        } catch {
            console.error("Queue scan failed. Pending attempts will be retried.");
        }
        if (!stopping) await sleep(5000);
    }
    await worker.close();
    await queue.close();
    await Attempt.db.close();
}

main().catch(() => {
    console.error("Execution worker failed to start. Check MongoDB and Redis configuration.");
    process.exit(1);
});
