import jwt from "jsonwebtoken";
import mongoose from "mongoose";

export function verifyUserClaims(token: string, secret: string, now = Date.now()) {
    const decoded = jwt.verify(token, secret, {
        algorithms: ["HS256"],
        clockTimestamp: Math.floor(now / 1000)
    });
    if (typeof decoded === "string" || typeof decoded.userId !== "string" ||
        !mongoose.isValidObjectId(decoded.userId)) return null;
    return { userId: decoded.userId, expiresAt: decoded.exp === undefined ? Infinity : decoded.exp * 1000 };
}

export function verifyUserToken(token: string, secret: string, now = Date.now()) {
    return verifyUserClaims(token, secret, now)?.userId ?? null;
}
