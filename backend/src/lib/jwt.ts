import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";

const encoder = new TextEncoder();

export type TokenPayload = {
  uid: string;
  email: string;
  /**
   * Password version: a short fingerprint of the user's password hash at the
   * time the token was issued. Changing/resetting the password changes the
   * hash, so every token issued before that stops working. Tokens issued
   * before this field existed don't carry it and are still accepted (so the
   * rollout doesn't log anyone out); they simply expire on their own.
   */
  pwv?: string;
};

export function passwordVersion(passwordHash: string) {
  return crypto.createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
}

function getSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "AUTH_SECRET is missing or too short. Set it in the backend environment (see .env.example)."
    );
  }
  return encoder.encode(secret);
}

/** Issue a session token for a user row (needs id, email and passwordHash). */
export async function signUserToken(user: { id: string; email: string; passwordHash: string }) {
  return new SignJWT({ uid: user.id, email: user.email, pwv: passwordVersion(user.passwordHash) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getSecret());
}

export async function verifyToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (typeof payload.uid === "string" && typeof payload.email === "string") {
      return {
        uid: payload.uid,
        email: payload.email,
        pwv: typeof payload.pwv === "string" ? payload.pwv : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}
