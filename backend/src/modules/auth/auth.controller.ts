import { Request, Response } from "express";

import {
    registerUser,
    loginUser,
    getCurrentUser,
    AuthError
} from "./auth.service";

import {
    registerSchema,
    loginSchema
} from "./auth.validation";

export const register = async (
    req: Request,
    res: Response
): Promise<void> => {

    try {
        const result = registerSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });
            return;
        }

        const user = await registerUser(result.data);

        res.status(201).json({
            success: true,
            message: "User registered successfully",
            user
        });

    } catch (error) {

        if (error instanceof AuthError) {
            res.status(error.statusCode).json({
                success: false,
                message: error.message
            });
            return;
        }

        res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

export const login = async (
    req: Request,
    res: Response
): Promise<void> => {

    try {
        const result = loginSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: result.error.issues
            });
            return;
        }

        const data = await loginUser(result.data);

        res.status(200).json({
            success: true,
            message: "Login successful",
            ...data
        });

    } catch (error) {

        if (error instanceof AuthError) {
            res.status(error.statusCode).json({
                success: false,
                message: error.message
            });
            return;
        }

        res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};
export const me = async (
    req: Request,
    res: Response
): Promise<void> => {

    try {
        if (!req.user) {
            res.status(401).json({
                success: false,
                message: "Authentication required"
            });
            return;
        }

        const user = await getCurrentUser(req.user.userId);

        res.status(200).json({
            success: true,
            user
        });

    } catch (error) {

        if (error instanceof AuthError) {
            res.status(error.statusCode).json({
                success: false,
                message: error.message
            });
            return;
        }

        res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};