import mongoose from "mongoose";
import { ENV } from "./environment";

export const connectDB = async (): Promise<void> => {
    try {
        await mongoose.connect(ENV.MONGO_URL);

        console.log("MongoDB connected successfully");
    } catch (error) {
        console.error("MongoDB connection failed");
        process.exit(1);
    }
};