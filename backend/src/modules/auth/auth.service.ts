import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { User } from "../users/user.model";
import { ENV } from "../../config/environment";
import { RegisterInput, LoginInput } from "./auth.types";

export class AuthError extends Error {
    constructor(
        message: string,
        public statusCode: number
    ) {
        super(message);
    }
}

export const registerUser = async (data: RegisterInput) => {

    const existingUser = await User.findOne({
        email: data.email
    });

    if (existingUser) {
        throw new AuthError("Email already registered", 409);
    }

    const hashedPassword = await bcrypt.hash(
        data.password,
        12
    );

    try {
        const user = await User.create({
            name: data.name,
            email: data.email,
            password: hashedPassword
        });

        return {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role
        };

    } catch (error) {
        if ((error as { code?: number }).code === 11000) {
            throw new AuthError("Email already registered", 409);
        }

        throw error;
    }
};

export const loginUser = async (data: LoginInput) => {

    const user = await User.findOne({
        email: data.email
    }).select("+password");

    if (!user || !user.isActive) {
        throw new AuthError("Invalid email or password", 401);
    }

    const isPasswordValid = await bcrypt.compare(
        data.password,
        user.password
    );

    if (!isPasswordValid) {
        throw new AuthError("Invalid email or password", 401);
    }

    const token = jwt.sign(
        {
            userId: user._id.toString()
        },
        ENV.JWT_SECRET,
        {
            expiresIn: "1h",
            algorithm: "HS256"
        }
    );

    return {
        token,
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role
        }
    };
};
export const getCurrentUser = async (userId: string) => {

    const user = await User.findById(userId);

    if (!user || !user.isActive) {
        throw new AuthError("User not found or inactive", 401);
    }

    return {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        createdAt: user.createdAt
    };
};