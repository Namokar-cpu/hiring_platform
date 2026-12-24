import type { PresenceStorage } from "./socket.presence";

// Compatible with a dedicated ioredis client. Connection ownership stays with the caller.
interface RedisClient {
    get(key: string): Promise<string | null>;
    eval(script: string, numberOfKeys: number, ...args: string[]): Promise<unknown>;
}

const compareAndSet = `
local current = redis.call("GET", KEYS[1])
if (current or "") ~= ARGV[1] then return 0 end
if ARGV[2] == "" then
    redis.call("DEL", KEYS[1])
else
    redis.call("SET", KEYS[1], ARGV[2], "PX", ARGV[3])
end
return 1
`;

export class RedisPresenceStorage implements PresenceStorage {
    constructor(private client: RedisClient) {}

    read(key: string) { return this.client.get(key); }

    async replace(key: string, expected: string | null, value: string | null, ttlMs: number) {
        return await this.client.eval(compareAndSet, 1, key, expected ?? "", value ?? "", String(ttlMs)) === 1;
    }
}
