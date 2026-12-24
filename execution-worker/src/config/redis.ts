export function redisConnection(address = "redis://127.0.0.1:6379") {
    const url = new URL(address);
    const db = Number(url.pathname.slice(1) || 0);
    if (!["redis:", "rediss:"].includes(url.protocol) || !Number.isInteger(db) || db < 0) {
        throw new Error("Invalid REDIS_URL");
    }
    return {
        host: url.hostname, port: Number(url.port || 6379), db,
        username: decodeURIComponent(url.username) || undefined,
        password: decodeURIComponent(url.password) || undefined,
        tls: url.protocol === "rediss:" ? {} : undefined
    };
}
