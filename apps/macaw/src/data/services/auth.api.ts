import { responseHandler } from "../helpers/responseHandler";
import { AuthSessionResponseDto, UserMeResponse } from "@calamo/shared";

interface LoginCredentials {
  email: string;
  password: string;
}

interface SignupCredentials {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

/**
 * Login user with email and password
 */
export async function login(credentials: LoginCredentials) {
  return responseHandler<AuthSessionResponseDto>("/auth/login", {
    method: "POST",
    body: credentials,
  });
}

/**
 * Sign up a new user
 */
export async function signup(credentials: SignupCredentials) {
  return responseHandler<AuthSessionResponseDto>("/auth/signup", {
    method: "POST",
    body: credentials,
  });
}

/**
 * Logout the current user
 */
export async function logout() {
  return responseHandler<void>("/auth/logout", { method: "POST" });
}

/**
 * Get the current authenticated user
 */
export async function getCurrentUser() {
  return responseHandler<UserMeResponse>("/auth/me", {
    method: "GET",
  });
}
