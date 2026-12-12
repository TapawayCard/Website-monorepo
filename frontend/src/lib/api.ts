import { headers } from "next/headers";

// Server-side helper for talking to the TapAway backend API.
// The browser never calls the backend directly - Next.js route handlers and
// server components use these helpers, so auth cookies stay same-origin.

export function backendBase() {
  const base = process.env.BACKEND_API_URL;
  if (!base) {
    throw new Error(
      "BACKEND_API_URL is not set. Point it at your Railway backend (see .env.example)."
    );
  }
  return base.replace(/\/$/, "");
}

export function backendUrl(path: string) {
  return `${backendBase()}${path.startsWith("/") ? path : `/${path}`}`;
}

type ApiOptions = {
  method?: string;
  token?: string | null;
  body?: unknown;
  /** cache behaviour for server components; defaults to no-store */
  cache?: RequestCache;
};

/*
  The backend rate-limits per visitor, but every request reaches it from this
  server, so pass the visitor's IP along. On Vercel, x-forwarded-for / x-real-ip
  are set by the platform itself. INTERNAL_API_SECRET (same value on both
  services) lets the backend trust this header; see backend/.env.example.
*/
async function visitorHeaders(): Promise<Record<string, string>> {
  try {
    const h = await headers(); // async in Next 15
    const ip =
      h.get("x-real-ip")?.trim() ||
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "";
    if (!ip) return {};
    const out: Record<string, string> = { "X-TapAway-Client-IP": ip };
    const secret = process.env.INTERNAL_API_SECRET;
    if (secret) out["X-TapAway-Proxy-Secret"] = secret;
    return out;
  } catch {
    // Outside a request (e.g. build time) there are no incoming headers.
    return {};
  }
}

/** Fetch JSON from the backend. Returns { ok, status, data }. */
export async function apiFetch(path: string, opts: ApiOptions = {}) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(await visitorHeaders()),
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  let res: Response;
  try {
    res = await fetch(backendUrl(path), {
      method: opts.method || "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: opts.cache || "no-store",
    });
  } catch (e) {
    // Backend unreachable (e.g. mid-redeploy): report a clean 503 instead of
    // throwing, so forms show a readable message rather than a crash.
    console.error("[apiFetch] backend unreachable", path, e);
    return {
      ok: false,
      status: 503,
      data: { error: "We're having trouble connecting right now. Please try again in a moment." },
    };
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}
