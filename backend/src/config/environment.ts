import dotenv from "dotenv";

dotenv.config();

if (!process.env.MONGO_URL) {
    throw new Error("MONGO_URL is missing");
}

if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing");
}

export const ENV = {
    PORT: Number(process.env.PORT || 3000),
    MONGO_URL: process.env.MONGO_URL,
    NODE_ENV: process.env.NODE_ENV || "development",
    JWT_SECRET: process.env.JWT_SECRET
};