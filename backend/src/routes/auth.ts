import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { hashPassword, verifyPassword, burnPasswordCheck } from "../lib/password";
import { signUserToken } from "../lib/jwt";
import { ah } from "../lib/asyncHandler";
import {
  limits, hit, peek, clearKey, tooMany,
  loginFailKey, LOGIN_FAILS, loginIpFailKey, LOGIN_IP_FAILS,
} from "../lib/rateLimit";
import { signupSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema } from "../lib/validators";
import { generateResetToken, hashResetToken, RESET_TOKEN_TTL_MS } from "../lib/resetToken";
import { sendMail } from "../lib/mail";
import { logRegistration } from "../lib/sheets";

export const authRouter = Router();

authRouter.post("/signup", limits.signup, ah(async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
  }
  const { fullName, email, phone, username, password } = parsed.data;

  const [emailTaken, usernameTaken] = await Promise.all([
    prisma.user.findUnique({ where: { email } }),
    prisma.profile.findUnique({ where: { username } }),
  ]);
  if (emailTaken) return res.status(409).json({ error: "An account with this email already exists." });
  if (usernameTaken) return res.status(409).json({ error: "That username is already taken." });

  const passwordHash = await hashPassword(password);
  let user;
  try {
    user = await prisma.user.create({
      data: {
        email,
        phone: phone || null,
        passwordHash,
        privacyAcceptedAt: new Date(),
        profile: { create: { username, fullName, email, phone: phone || null } },
      },
    });
  } catch (e) {
    // Two signups racing for the same email/username: the unique index wins.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const target = String((e.meta as { target?: unknown } | undefined)?.target ?? "");
      return res.status(409).json({
        error: target.includes("username")
          ? "That username is already taken."
          : "An account with this email already exists.",
      });
    }
    throw e;
  }

  // Log the new registration to the Google Sheet (best-effort, never blocks).
  void logRegistration({
    fullName,
    email,
    phone: phone || null,
    username,
    userId: user.id,
  }).catch((e) => console.error("[sheets registration]", e));

  const token = await signUserToken(user);
  return res.status(201).json({ token, username });
}));

authRouter.post("/login", ah(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
  }
  const { email, password } = parsed.data;

  const failKey = loginFailKey(req, email);
  const ipFailKey = loginIpFailKey(req);
  const wait = peek(failKey, LOGIN_FAILS.max) || peek(ipFailKey, LOGIN_IP_FAILS.max);
  if (wait) return tooMany(res, wait);

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = user
    ? await verifyPassword(password, user.passwordHash)
    : (await burnPasswordCheck(password), false);
  if (!user || !valid) {
    hit(failKey, LOGIN_FAILS.max, LOGIN_FAILS.windowMs);
    hit(ipFailKey, LOGIN_IP_FAILS.max, LOGIN_IP_FAILS.windowMs);
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  clearKey(failKey);

  const token = await signUserToken(user);
  return res.json({ token });
}));

authRouter.post("/forgot-password", limits.forgotIp, limits.forgot, ah(async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
  }
  const { email } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  // Always respond the same way whether or not the account exists, so this
  // endpoint can't be used to check which emails have TapAway accounts.
  if (user) {
    const { token, hash } = generateResetToken();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetTokenHash: hash,
        resetTokenExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    });

    const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
    const resetLink = `${frontendUrl}/reset-password?token=${token}`;

    void sendMail({
      to: user.email,
      subject: "Reset your TapAwayCards password",
      html: `
        <div style="font-family:system-ui,Arial,sans-serif;max-width:480px">
          <h2 style="color:#1e7bb4">Reset your password</h2>
          <p>We received a request to reset your TapAwayCards password. This link expires in 1 hour.</p>
          <p><a href="${resetLink}" style="display:inline-block;margin-top:8px;padding:10px 20px;background:#1e7bb4;color:#fff;border-radius:999px;text-decoration:none">Reset password</a></p>
          <p style="color:#667;font-size:13px">If you didn't request this, you can safely ignore this email - your password won't change.</p>
        </div>`,
    }).catch((e) => console.error("[forgot-password email]", e));
  }

  return res.json({ ok: true });
}));

authRouter.post("/reset-password", limits.reset, ah(async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
  }
  const { token, password } = parsed.data;
  const hash = hashResetToken(token);

  const user = await prisma.user.findFirst({
    where: { resetTokenHash: hash, resetTokenExpiresAt: { gt: new Date() } },
  });
  if (!user) {
    return res.status(400).json({ error: "This reset link is invalid or has expired." });
  }

  const passwordHash = await hashPassword(password);
  // The new hash changes the user's password version, which invalidates
  // every session token issued before the reset (see lib/jwt.ts).
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, resetTokenHash: null, resetTokenExpiresAt: null },
  });

  // Proving ownership via the emailed link also lifts any wrong-password
  // lockout for this visitor, so they can log in again straight away.
  clearKey(loginFailKey(req, updated.email));

  const authToken = await signUserToken(updated);
  return res.json({ token: authToken });
}));
