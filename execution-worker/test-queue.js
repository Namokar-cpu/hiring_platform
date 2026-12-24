const { Queue, Worker } = require("bullmq");

const connection = {
    host: "127.0.0.1",
    port: 6380
};

// Create a queue
const queue = new Queue("demo-queue", {
    connection
});

// Create a worker
const worker = new Worker(
    "demo-queue",
    async (job) => {
        console.log("Processing job:", job.id);
        console.log("Candidate:", job.data.name);

        return "Evaluation completed";
    },
    { connection }
);

// Listen for completed jobs
worker.on("completed", (job, result) => {
    console.log("Result:", result);
});

worker.on("error", console.error);

// Add a job
async function addJob() {
    await queue.add("evaluate-code", {
        name: "Namokar"
    }, {
        removeOnComplete: true
    });

    console.log("Job added successfully");
}

addJob().catch(console.error);