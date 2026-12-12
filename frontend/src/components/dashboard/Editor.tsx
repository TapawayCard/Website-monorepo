"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Logo from "@/components/ui/Logo";
import ImageCropper from "@/components/dashboard/ImageCropper";
import PublicProfile, {
  type PublicProfileData,
} from "@/components/profile/PublicProfile";

type EditLink = {
  id?: string;
  type: "SOCIAL" | "CUSTOM";
  platform: string;
  label: string;
  url: string;
  active: boolean;
};

type State = {
  username: string;
  fullName: string;
  headline: string;
  company: string;
  bio: string;
  avatarUrl: string;
  accent: string;
  phone: string;
  email: string;
  whatsapp: string;
  website: string;
  location: string;
  views: number;
  links: EditLink[];
};

const SOCIALS = ["linkedin", "instagram", "facebook", "twitter", "youtube", "whatsapp"];
const SOCIAL_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  facebook: "Facebook",
  twitter: "X (Twitter)",
  youtube: "YouTube",
  whatsapp: "WhatsApp",
};

const field =
  "w-full rounded-xl border border-white/12 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none transition-colors placeholder:text-white/30 focus:border-brand-sky";
const labelCls = "mb-1.5 block text-xs font-medium text-white/55";

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function Section({ title, children, desc }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="glass-strong rounded-2xl p-5">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      {desc && <p className="mt-0.5 text-xs text-white/45">{desc}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </div>
  );
}

export default function Editor({
  initial,
  siteUrl,
  email,
}: {
  initial: State;
  siteUrl: string;
  email: string;
}) {
  const router = useRouter();
  const [s, setS] = useState<State>(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [photoErr, setPhotoErr] = useState("");
  const [cropSrc, setCropSrc] = useState<string | null>(null);

  // Unsaved-changes tracking: compare against the last saved snapshot.
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initial));
  const dirty = JSON.stringify(s) !== savedSnapshot;

  // Warn before closing/reloading the tab with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Success toasts fade on their own; errors stay until the next save.
  useEffect(() => {
    if (msg?.kind !== "ok") return;
    const t = setTimeout(() => setMsg(null), 3500);
    return () => clearTimeout(t);
  }, [msg]);

  function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file
    if (!file) return;
    setPhotoErr("");
    if (!file.type.startsWith("image/")) {
      setPhotoErr("Please choose an image file (JPG, PNG or WebP).");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setPhotoErr("That image is too large. Please pick one under 12MB.");
      return;
    }
    setCropSrc(URL.createObjectURL(file));
  }

  function closeCropper() {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
  }

  const host = siteUrl.replace(/^https?:\/\//, "");
  const profileUrl = `${siteUrl}/u/${s.username}`;

  function set<K extends keyof State>(key: K, value: State[K]) {
    setS((prev) => ({ ...prev, [key]: value }));
  }

  function updateLink(i: number, patch: Partial<EditLink>) {
    setS((prev) => {
      const links = [...prev.links];
      links[i] = { ...links[i], ...patch };
      return { ...prev, links };
    });
  }
  function addLink(type: "SOCIAL" | "CUSTOM") {
    setS((prev) => ({
      ...prev,
      links: [
        ...prev.links,
        {
          type,
          platform: type === "SOCIAL" ? "linkedin" : "",
          label: type === "SOCIAL" ? "LinkedIn" : "",
          url: "",
          active: true,
        },
      ],
    }));
  }
  function removeLink(i: number) {
    setS((prev) => ({ ...prev, links: prev.links.filter((_, idx) => idx !== i) }));
  }
  function move(i: number, dir: -1 | 1) {
    setS((prev) => {
      const links = [...prev.links];
      const j = i + dir;
      if (j < 0 || j >= links.length) return prev;
      [links[i], links[j]] = [links[j], links[i]];
      return { ...prev, links };
    });
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const pRes = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: s.fullName,
          headline: s.headline,
          company: s.company,
          bio: s.bio,
          avatarUrl: s.avatarUrl,
          accent: s.accent,
          phone: s.phone,
          email: s.email,
          whatsapp: s.whatsapp,
          website: s.website,
          location: s.location,
        }),
      });
      const pData = await pRes.json();
      if (!pRes.ok) throw new Error(pData.error || "Could not save profile");

      const lRes = await fetch("/api/links", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          links: s.links.map((l) => ({
            type: l.type,
            platform: l.platform,
            label: l.label,
            url: l.url,
            active: l.active,
          })),
        }),
      });
      const lData = await lRes.json();
      if (!lRes.ok) throw new Error(lData.error || "Could not save links");

      setSavedSnapshot(JSON.stringify(s));
      setMsg({ kind: "ok", text: "Saved! Your profile is live." });
      router.refresh();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof Error ? err.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    if (dirty && !window.confirm("You have unsaved changes. Log out anyway?")) return;
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  const preview: PublicProfileData = useMemo(
    () => ({
      username: s.username,
      fullName: s.fullName || "Your Name",
      headline: s.headline || null,
      company: s.company || null,
      bio: s.bio || null,
      avatarUrl: s.avatarUrl || null,
      accent: s.accent || "#54b3e6",
      phone: s.phone || null,
      email: s.email || null,
      whatsapp: s.whatsapp || null,
      website: s.website || null,
      location: s.location || null,
      links: s.links
        .filter((l) => l.active && l.url)
        .map((l, i) => ({
          id: String(i),
          type: l.type,
          platform: l.platform || null,
          label: l.label || l.url,
          url: l.url,
        })),
    }),
    [s]
  );

  return (
    <div className="min-h-screen bg-navy-950 text-white">
      {/* top bar */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-navy-950/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <Link href="/">
            <Logo className="text-white" />
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <a
              href={`/u/${s.username}`}
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white/80 hover:text-white sm:inline-flex"
            >
              View profile ↗
            </a>
            {dirty && !saving && (
              <span className="hidden text-xs text-amber-300/90 md:inline" aria-live="polite">
                Unsaved changes
              </span>
            )}
            <button
              onClick={save}
              disabled={saving}
              className={`btn-primary !px-5 !py-2.5 !text-sm disabled:opacity-60 ${dirty ? "ring-2 ring-amber-300/60 ring-offset-2 ring-offset-navy-950" : ""}`}
            >
              {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
            </button>
            <button onClick={logout} className="min-h-[44px] rounded-full px-3 py-2 text-sm text-white/60 hover:text-white">
              Log out
            </button>
          </div>
        </div>
      </header>

      {/* Save result, shown where you are (the Save button is in the header,
          so a message at the bottom of the form was easy to miss). */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center px-4">
        {msg && (
          <div
            role={msg.kind === "err" ? "alert" : "status"}
            className={`pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-2xl backdrop-blur-xl ${
              msg.kind === "ok"
                ? "border-brand-sky/40 bg-navy-900/95 text-white"
                : "border-red-400/40 bg-red-950/90 text-red-100"
            }`}
          >
            <span>{msg.kind === "ok" ? "✓" : "!"}</span>
            <span className="flex-1">{msg.text}</span>
            <button onClick={() => setMsg(null)} aria-label="Dismiss" className="-my-1 -mr-1 min-h-[32px] min-w-[32px] rounded-full text-white/60 hover:text-white">
              ✕
            </button>
          </div>
        )}
      </div>

      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-8 lg:grid-cols-[1.15fr_0.85fr]">
        {/* editor column */}
        <div className="space-y-5">
          <div className="glass rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-white/45">Signed in as {email}</p>
                <p className="mt-1 text-sm">
                  Your link:{" "}
                  <a href={`/u/${s.username}`} target="_blank" rel="noreferrer" className="font-medium text-brand-sky">
                    {host}/u/{s.username}
                  </a>
                </p>
              </div>
              <div className="rounded-xl bg-white/5 px-4 py-2 text-center">
                <p className="text-lg font-bold">{s.views}</p>
                <p className="text-[10px] uppercase tracking-wide text-white/45">Profile views</p>
              </div>
            </div>
          </div>

          <Section title="Profile" desc="This is what people see when they tap your card.">
            {/* photo upload */}
            <div>
              <label className={labelCls}>Profile photo</label>
              <div className="flex items-center gap-4">
                <div
                  className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-white/12 bg-white/5"
                  aria-hidden
                >
                  {s.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.avatarUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sm font-semibold text-white/60">
                      {initials(s.fullName) || "TA"}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white/85 hover:text-white"
                  >
                    {s.avatarUrl ? "Change photo" : "Upload photo"}
                  </button>
                  {s.avatarUrl && (
                    <button
                      type="button"
                      onClick={() => set("avatarUrl", "")}
                      className="rounded-full px-3 py-2 text-sm text-white/55 hover:text-red-300"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={onPickPhoto}
                />
              </div>
              {photoErr ? (
                <p className="mt-1.5 text-xs text-red-400">{photoErr}</p>
              ) : (
                <p className="mt-1.5 text-xs text-white/55">
                  JPG, PNG or WebP. You can crop it to a square next.
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ed-name" className={labelCls}>Full name</label>
                <input id="ed-name" className={field} value={s.fullName} onChange={(e) => set("fullName", e.target.value)} />
              </div>
              <div>
                <label htmlFor="ed-headline" className={labelCls}>Designation / headline</label>
                <input id="ed-headline" className={field} value={s.headline} onChange={(e) => set("headline", e.target.value)} placeholder="Product Designer" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ed-company" className={labelCls}>Company</label>
                <input id="ed-company" autoComplete="organization" className={field} value={s.company} onChange={(e) => set("company", e.target.value)} />
              </div>
            </div>
            <div>
              <label htmlFor="ed-bio" className={labelCls}>Bio</label>
              <textarea id="ed-bio" className={field} rows={3} value={s.bio} onChange={(e) => set("bio", e.target.value)} maxLength={400} placeholder="A line or two about you." />
            </div>
            <div className="flex items-center gap-3">
              <label htmlFor="ed-accent" className={labelCls + " !mb-0"}>Theme colour</label>
              <input id="ed-accent" type="color" value={s.accent} onChange={(e) => set("accent", e.target.value)} className="h-9 w-14 cursor-pointer rounded-lg border border-white/15 bg-transparent" />
              <span className="text-xs text-white/45">{s.accent}</span>
            </div>
          </Section>

          <Section title="Contact" desc="Quick-action buttons on your profile.">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ed-phone" className={labelCls}>Phone</label>
                <input id="ed-phone" type="tel" inputMode="tel" autoComplete="tel" className={field} value={s.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+91 …" />
              </div>
              <div>
                <label htmlFor="ed-whatsapp" className={labelCls}>WhatsApp number</label>
                <input id="ed-whatsapp" type="tel" inputMode="tel" className={field} value={s.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="9198…" />
              </div>
              <div>
                <label htmlFor="ed-email" className={labelCls}>Email</label>
                <input id="ed-email" type="email" inputMode="email" autoCapitalize="none" autoComplete="email" className={field} value={s.email} onChange={(e) => set("email", e.target.value)} />
              </div>
              <div>
                <label htmlFor="ed-website" className={labelCls}>Website</label>
                <input id="ed-website" type="url" inputMode="url" autoCapitalize="none" className={field} value={s.website} onChange={(e) => set("website", e.target.value)} placeholder="https://…" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ed-location" className={labelCls}>Location (Google Maps link or address)</label>
                <input id="ed-location" className={field} value={s.location} onChange={(e) => set("location", e.target.value)} placeholder="https://maps.google.com/?q=…" />
              </div>
            </div>
          </Section>

          <Section title="Links" desc="Add social profiles and custom links. Use the arrows to change their order.">
            <div className="space-y-3">
              {s.links.map((l, i) => (
                <div key={i} className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/60">
                      {l.type === "SOCIAL" ? "Social" : "Custom"}
                    </span>
                    <div className="ml-auto flex items-center gap-1">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="h-11 w-11 rounded-lg text-white/60 hover:bg-white/10 disabled:opacity-30" aria-label="Move link up">↑</button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === s.links.length - 1} className="h-11 w-11 rounded-lg text-white/60 hover:bg-white/10 disabled:opacity-30" aria-label="Move link down">↓</button>
                      <label className="ml-1 flex min-h-[44px] cursor-pointer items-center gap-1.5 px-1 text-xs text-white/60">
                        <input type="checkbox" className="h-4 w-4" checked={l.active} onChange={(e) => updateLink(i, { active: e.target.checked })} />
                        Show
                      </label>
                      <button type="button" onClick={() => removeLink(i)} className="h-11 w-11 rounded-lg text-red-400/80 hover:bg-red-500/10" aria-label="Delete link">✕</button>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-[auto_1fr]">
                    {l.type === "SOCIAL" ? (
                      <select
                        aria-label="Platform"
                        className={field + " sm:w-36"}
                        value={l.platform}
                        onChange={(e) => {
                          const p = e.target.value;
                          updateLink(i, { platform: p, label: SOCIAL_LABELS[p] ?? p.charAt(0).toUpperCase() + p.slice(1) });
                        }}
                      >
                        {SOCIALS.map((p) => (
                          <option key={p} value={p}>{SOCIAL_LABELS[p] ?? p}</option>
                        ))}
                      </select>
                    ) : (
                      <input className={field + " sm:w-40"} aria-label="Link label" value={l.label} onChange={(e) => updateLink(i, { label: e.target.value })} placeholder="Label" />
                    )}
                    <input className={field} type="url" inputMode="url" autoCapitalize="none" spellCheck={false} aria-label="Link URL" value={l.url} onChange={(e) => updateLink(i, { url: e.target.value })} placeholder="https://…" />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => addLink("SOCIAL")} className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 hover:text-white">
                + Social link
              </button>
              <button onClick={() => addLink("CUSTOM")} className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 hover:text-white">
                + Custom link
              </button>
            </div>
          </Section>

        </div>

        {/* live preview */}
        <div className="lg:sticky lg:top-24 lg:h-fit">
          <p className="mb-3 text-center text-xs uppercase tracking-wide text-white/55">Live preview</p>
          <div className="mx-auto max-w-sm overflow-hidden rounded-[2.2rem] border border-white/10 shadow-2xl">
            <div className="scale-100 origin-top">
              <PublicProfile profile={preview} profileUrl={profileUrl} />
            </div>
          </div>
        </div>
      </div>

      {cropSrc && (
        <ImageCropper
          src={cropSrc}
          onCancel={closeCropper}
          onApply={(dataUrl) => {
            set("avatarUrl", dataUrl);
            closeCropper();
          }}
        />
      )}
    </div>
  );
}
