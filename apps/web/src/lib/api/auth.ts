import { apiRequest } from "./client";
import type {
  AuthResponse,
  SignupInput,
  LoginInput,
  VerifyEmailInput,
  ForgotPasswordInput,
  ResetPasswordInput,
} from "@/lib/types";

export const authApi = {
  signup: (data: SignupInput): Promise<AuthResponse> =>
    apiRequest("/api/auth/sign-up/email", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  login: (data: LoginInput): Promise<AuthResponse> =>
    apiRequest("/api/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  googleLogin: (callbackURL: string): Promise<{ url?: string; redirect?: boolean }> =>
    apiRequest("/api/auth/sign-in/social", {
      method: "POST",
      body: JSON.stringify({
        provider: "google",
        callbackURL,
        disableRedirect: true,
      }),
    }),
  verifyEmail: (data: VerifyEmailInput): Promise<AuthResponse> =>
    apiRequest("/api/auth/verify-email", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  forgotPassword: (data: ForgotPasswordInput): Promise<void> =>
    apiRequest("/api/auth/request-password-reset", {
      method: "POST",
      body: JSON.stringify({
        email: data.email,
        redirectTo:
          typeof window !== "undefined"
            ? `${window.location.origin}/reset-password`
            : undefined,
      }),
    }),
  resetPassword: (data: ResetPasswordInput): Promise<void> =>
    apiRequest("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({
        newPassword: data.password,
        token: data.token,
      }),
    }),
  logout: (): Promise<void> =>
    apiRequest("/api/auth/sign-out", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  resendVerification: (email: string): Promise<void> =>
    apiRequest("/api/auth/send-verification-email", {
      method: "POST",
      body: JSON.stringify({
        email,
        callbackURL:
          typeof window !== "undefined"
            ? `${window.location.origin}/dashboard`
            : undefined,
      }),
    }),
};
