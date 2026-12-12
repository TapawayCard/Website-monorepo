import { redirect } from "next/navigation";
import { getToken } from "@/lib/session";
import { apiFetch } from "@/lib/api";
import Editor from "@/components/dashboard/Editor";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const token = await getToken();
  if (!token) redirect("/login");

  const { ok, status, data } = await apiFetch("/me/profile", { token });
  // Expired/revoked session: send to login with a flag so the middleware
  // clears the stale cookie (otherwise it would bounce straight back here,
  // looping forever). Any other failure is a real error, not a logout.
  if (status === 401 || status === 404) redirect("/login?session=expired");
  if (!ok || !data?.profile) {
    throw new Error("Could not load your dashboard. Please try again in a moment.");
  }

  const profile = data.profile;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  return (
    <Editor
      siteUrl={siteUrl}
      email={data.email || ""}
      initial={{
        username: profile.username,
        fullName: profile.fullName,
        headline: profile.headline ?? "",
        company: profile.company ?? "",
        bio: profile.bio ?? "",
        avatarUrl: profile.avatarUrl ?? "",
        accent: profile.accent || "#54b3e6",
        phone: profile.phone ?? "",
        email: profile.email ?? "",
        whatsapp: profile.whatsapp ?? "",
        website: profile.website ?? "",
        location: profile.location ?? "",
        views: profile.views ?? 0,
        links: (profile.links ?? []).map((l: any) => ({
          id: l.id,
          type: l.type,
          platform: l.platform ?? "",
          label: l.label,
          url: l.url,
          active: l.active ?? true,
        })),
      }}
    />
  );
}
