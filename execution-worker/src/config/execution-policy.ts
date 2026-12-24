export const image = "node:24-bookworm-slim";
export const outputLimit = 65536;
export const containerLimits = [
    "--network=none", "--read-only", "--user=65534:65534",
    "--cap-drop=ALL", "--security-opt=no-new-privileges", "--pids-limit=32",
    "--memory=192m", "--memory-swap=192m", "--cpus=1", "--log-driver=none",
    "--ulimit", "nofile=64:64", "--ulimit", "core=0:0"
];
