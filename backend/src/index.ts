import "dotenv/config";
import express from "express";
import cors from "cors";
import { Prisma } from "@prisma/client";
import { authRouter } from "./routes/auth";
import { meRouter } from "./routes/me";
import { profilesRouter } from "./routes/profiles";
import { contactRouter } from "./routes/contact";
import { ordersRouter } from "./routes/orders";

// Last-resort safety net: log a stray rejected promise instead of letting
// Node exit the process (its default since v15) and take the API down.
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason);
});

const app = express();

// Railway terminates TLS in front of us; trust that one hop so req.ip is the
// real caller (used by the rate limiter for direct, non-proxied requests).
app.set("trust proxy", 1);

// Base64 images (profile photo, logos, payment screenshot) ride in JSON. The
// payment-proof schema allows up to 6MB of data URL, so the body limit must be
// above that or valid uploads are rejected before validation.
app.use(express.json({ limit: "8mb" }));

// CORS — only needed if you call the API directly from a browser.
// The Next.js frontend proxies server-side, so this is optional but handy.
const origins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: origins.length ? origins : true,
    credentials: true,
  })
);

// Health check (Railway pings this)
app.get("/", (_req, res) => res.json({ ok: true, service: "tapaway-api" }));
app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/auth", authRouter);
app.use("/me", meRouter);
app.use("/profiles", profilesRouter);
app.use("/contact", contactRouter);
app.use("/orders", ordersRouter);

// 404
app.use((_req, res) => res.status(404).json({ error: "Not found" }));

// Error handler
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _next: express.NextFunction
  ) => {
    const e = err as { type?: string; status?: number };
    // Bad JSON / oversized body from express.json(): client errors, not 500s.
    if (e?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid request body" });
    }
    if (e?.type === "entity.too.large") {
      return res.status(413).json({ error: "That file is too large. Please upload a smaller image." });
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        return res.status(409).json({ error: "That already exists. Please try a different value." });
      }
      if (err.code === "P2025") {
        return res.status(404).json({ error: "Not found" });
      }
    }
    if (typeof e?.status === "number" && e.status >= 400 && e.status < 500) {
      return res.status(e.status).json({ error: "Bad request" });
    }
    console.error("[error]", err);
    res.status(500).json({ error: "Internal server error" });
  }
);

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`TapAwayCards API listening on :${port}`);
});
