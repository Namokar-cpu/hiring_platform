import { Request, Response, NextFunction } from "express";
import { verifyUserToken } from "./verifyUserToken";
import { ENV } from "../config/environment";
import { User } from "../modules/users/user.model";

export const authenticate = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {

    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        res.status(401).json({
            success: false,
            message: "Authentication token required"
        });
        return;
    }

    const token = authHeader.split(" ")[1];

    let userId;

    try {
        userId = verifyUserToken(token, ENV.JWT_SECRET);
    } catch {
        res.status(401).json({
            success: false,
            message: "Invalid or expired token"
        });
        return;
    }

    if (!userId) {
        res.status(401).json({
            success: false,
            message: "Invalid token payload"
        });
        return;
    }

    try {
        const user = await User.findById(userId);

        if (!user || !user.isActive) {
            res.status(401).json({
                success: false,
                message: "User not found or inactive"
            });
            return;
        }

        req.user = {
            userId: user._id.toString(),
            role: user.role
        };

        next();

    } catch (error) {
        next(error);
    }
};
