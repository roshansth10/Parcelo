"use server";

import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { prisma } from "@/server/db";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  clearSessionCookie,
  createSession,
  getRequestMeta,
  getSessionCookieToken,
  hashToken,
  revokeAllUserSessions,
  revokeSessionByToken,
  setSessionCookie,
} from "@/server/auth/session";
import { checkRateLimit } from "@/server/security/rate-limit";
import { getDefaultLandingRoute } from "@/server/rbac/permissions";
import { PASSWORD_RESET_TTL_MINUTES } from "@/lib/constants";
import {
  companySignupSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from "@/lib/validators/auth";
import { ValidationError } from "@/server/errors";
import { runAction } from "./_wrap";
import { writeAuditLog } from "@/server/services/audit";
import { registerCompany } from "@/server/services/companies";
import type { z } from "zod";

export async function loginAction(rawInput: {
  email: string;
  password: string;
}) {
  return runAction(async () => {
    const input = loginSchema.parse(rawInput);
    const meta = await getRequestMeta();
    const rateKey = `login:${meta.ip ?? "unknown"}:${input.email}`;
    checkRateLimit(rateKey, 5, 60 * 1000);

    const user = await prisma.user.findUnique({
      where: { email: input.email },
      include: { company: { select: { id: true, status: true } } },
    });

    if (!user) {
      throw new ValidationError("Invalid email or password");
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new ValidationError("Invalid email or password");
    }

    if (user.status !== "ACTIVE") {
      throw new ValidationError(
        "Your account has been deactivated. Contact your administrator."
      );
    }

    if (user.role !== "SUPER_ADMIN") {
      if (!user.company || user.company.status === "SUSPENDED") {
        throw new ValidationError(
          "Your company workspace is currently suspended."
        );
      }
    }

    const { token, expiresAt } = await createSession(user.id, meta);
    await setSessionCookie(token, expiresAt);

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await writeAuditLog(prisma, {
      companyId: user.companyId,
      actorId: user.id,
      action: "auth.login",
      entityType: "User",
      entityId: user.id,
      ip: meta.ip,
    });

    return {
      redirectTo: getDefaultLandingRoute(user.role),
    };
  });
}

export async function registerCompanyAction(
  rawInput: z.infer<typeof companySignupSchema>
) {
  return runAction(async () => {
    const input = companySignupSchema.parse(rawInput);
    const meta = await getRequestMeta();
    checkRateLimit(`signup:${meta.ip ?? "unknown"}`, 5, 15 * 60 * 1000);
    await registerCompany(input, meta);

    return { redirectTo: "/login?registered=1" };
  });
}

export async function logoutAction() {
  const token = await getSessionCookieToken();
  if (token) {
    await revokeSessionByToken(token).catch(() => undefined);
  }
  await clearSessionCookie();
  redirect("/login");
}

export async function forgotPasswordAction(rawInput: { email: string }) {
  return runAction(async () => {
    const input = forgotPasswordSchema.parse(rawInput);
    const meta = await getRequestMeta();
    checkRateLimit(
      `forgot:${meta.ip ?? "unknown"}`,
      3,
      15 * 60 * 1000
    );

    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, email: true, status: true },
    });

    if (user && user.status === "ACTIVE") {
      const rawToken = crypto.randomBytes(32).toString("base64url");
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(
        Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000
      );

      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      const appUrl = process.env.APP_URL || "http://localhost:3000";
      const resetUrl = `${appUrl}/reset-password/${rawToken}`;
      if (process.env.NODE_ENV !== "production") {
        console.info(
          `[Parcelo Dev Password Reset] For ${user.email}: ${resetUrl}`
        );
      }
    }

    return {
      message: "If the account exists, a reset link has been sent.",
    };
  });
}

export async function resetPasswordAction(rawInput: {
  token: string;
  password: string;
  confirmPassword: string;
}) {
  return runAction(async () => {
    const input = resetPasswordSchema.parse(rawInput);
    const tokenHash = hashToken(input.token);

    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.usedAt || record.expiresAt <= new Date()) {
      throw new ValidationError(
        "This password reset link is invalid or has expired."
      );
    }

    const passwordHash = await hashPassword(input.password);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash, mustChangePassword: false },
      });
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });
    });

    await revokeAllUserSessions(record.userId);

    return { message: "Your password has been updated. You can now sign in." };
  });
}
