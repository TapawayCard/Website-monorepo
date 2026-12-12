import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";

// Fast gate: redirect based on cookie presence. The backend is the source of
// truth - protected pages re-validate the token server-side and redirect to
// /login on a 401, so a stale cookie can never expose private data.
export function middleware(req: NextRequest) {
  const hasToken = Boolean(req.cookies.get(SESSION_COOKIE)?.value);
  const { pathname } = req.nextUrl;
  const isAuthPage = pathname === "/login" || pathname === "/signup";
  const isDashboard = pathname.startsWith("/dashboard");

  if (isDashboard && !hasToken) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // The dashboard found the session invalid: drop the stale cookie and show
  // the login page instead of redirecting back to the dashboard.
  if (isAuthPage && hasToken && req.nextUrl.searchParams.get("session") === "expired") {
    const res = NextResponse.next();
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  if (isAuthPage && hasToken) {
    const url = req.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/login", "/signup"],
};
