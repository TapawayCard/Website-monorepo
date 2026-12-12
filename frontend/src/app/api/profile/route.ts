import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api";
import { getToken } from "@/lib/session";

export async function GET() {
  const token = await getToken();
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { ok, status, data } = await apiFetch("/me/profile", { token });
  return NextResponse.json(ok ? data : { error: data?.error || "Error" }, { status });
}

export async function PUT(req: Request) {
  const token = await getToken();
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const { ok, status, data } = await apiFetch("/me/profile", {
    method: "PUT",
    token,
    body,
  });
  return NextResponse.json(ok ? data : { error: data?.error || "Error" }, { status });
}
