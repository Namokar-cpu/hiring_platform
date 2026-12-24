import express, {
    Request,
    Response,
    NextFunction
} from "express";

import cors from "cors";
import mongoose from "mongoose";

import authRoutes from "./modules/auth/auth.routes";
import attemptRoutes from "./modules/attempts/attempt.routes";
import { publicInvitations } from "./modules/invitations/invitation.routes";
import { rooms } from "./modules/interviews/interview.routes";

import organizationRoutes from
    "./modules/organizations/organization.routes";

const app = express();

app.use(cors({
    origin: "http://localhost:5173"
}));

app.use(express.json());

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/attempts", attemptRoutes);
app.use("/api/invitations", publicInvitations);
app.use("/api/rooms", rooms);

app.use("/api/organizations", organizationRoutes);

// Home API
app.get("/", (req, res) => {
    res.json({
        message: "AI Powered Hiring Platform API",
        version: "1.0.0"
    });
});

// Health API
app.get("/health", (req, res) => {

    const connected =
        mongoose.connection.readyState === 1;

    res.status(connected ? 200 : 503).json({
        status: connected ? "healthy" : "unhealthy",
        database: connected
            ? "connected"
            : "disconnected",
        uptime: process.uptime()
    });
});

// Error handling middleware
app.use((
    error: Error,
    req: Request,
    res: Response,
    next: NextFunction
): void => {

    if (res.headersSent) {
        next(error);
        return;
    }

    res.status(500).json({
        success: false,
        message: "Internal server error"
    });
});

export default app;
