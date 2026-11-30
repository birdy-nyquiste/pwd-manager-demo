"use client";
import { createAuthClient } from "better-auth/client";
import { emailOTPClient } from "better-auth/client/plugins";

// Same-origin client: requests go to /api/auth/* on this site.
export const authClient = createAuthClient({ plugins: [emailOTPClient()] });
