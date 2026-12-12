import type { Request, Response, NextFunction } from "express";
import { verifyToken, passwordVersion } from "../lib/jwt";
import { prisma } from "../lib/prisma";

// Augment Express Request with the authenticated user.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
      userEmail?: string;
    }
  }
}

function bearer(req: Request) {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

/**
 * Resolve the session for a request, or null. Checks the user still exists
 * and, for tokens that carry a password version, that the password hasn't
 * been changed since the token was issued.
 */
export async function resolveSession(req: Request) {
  const token = bearer(req);
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload) return null;
  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    select: { id: true, email: true, passwordHash: true },
  });
  if (!user) return null;
  if (payload.pwv && payload.pwv !== passwordVersion(user.passwordHash)) return null;
  return { userId: user.id, email: user.email };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    if (!bearer(req)) return res.status(401).json({ error: "Unauthorized" });
    const session = await resolveSession(req);
    if (!session) return res.status(401).json({ error: "Invalid or expired session" });
    req.userId = session.userId;
    req.userEmail = session.email;
    next();
  } catch (e) {
    next(e);
  }
}
