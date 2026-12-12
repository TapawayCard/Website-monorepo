"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthShell from "@/components/ui/AuthShell";
import PasswordInput from "@/components/ui/PasswordInput";

const field =
  "w-full rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-white/35 focus:border-brand-sky";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/^https?:\/\//, "") || "tapawaycard.com";

export default function SignupPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [username, setUsername] = useState("");
  const [agree, setAgree] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!agree) {
      setError("Please accept the Privacy Policy and Terms to continue.");
      return;
    }
    setLoading(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.get("fullName"),
          email: form.get("email"),
          phone: form.get("phone"),
          username: form.get("username"),
          password: form.get("password"),
          privacyConsent: agree,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sign up failed");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign up failed");
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={
        <>
          Create your <span className="accent-serif">identity.</span>
        </>
      }
      subtitle="Set up your account, then claim your TapAwayCards link."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-brand-sky hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="su-name" className="mb-1.5 block text-xs font-medium text-white/60">Full name</label>
          <input id="su-name" name="fullName" autoComplete="name" required className={field} placeholder="Ananya Rao" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="su-email" className="mb-1.5 block text-xs font-medium text-white/60">Email</label>
            <input id="su-email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" required className={field} placeholder="you@email.com" />
          </div>
          <div>
            <label htmlFor="su-phone" className="mb-1.5 block text-xs font-medium text-white/60">Mobile <span className="text-white/40">(optional)</span></label>
            <input id="su-phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" className={field} placeholder="+91 …" />
          </div>
        </div>
        <div>
          <label htmlFor="su-username" className="mb-1.5 block text-xs font-medium text-white/60">Username</label>
          <input
            id="su-username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            className={field}
            placeholder="yourname"
          />
          <p className="mt-1.5 text-xs text-white/55">
            Your profile: {siteUrl}/u/
            <span className="text-brand-sky">{username || "yourname"}</span>
          </p>
        </div>
        <div>
          <label htmlFor="su-password" className="mb-1.5 block text-xs font-medium text-white/60">Password</label>
          <PasswordInput id="su-password" name="password" autoComplete="new-password" required minLength={8} className={field} placeholder="At least 8 characters" />
        </div>

        <label className="flex items-start gap-2.5 text-xs text-white/60">
          <input
            type="checkbox"
            checked={agree}
            onChange={(e) => setAgree(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span>
            I agree to the{" "}
            <Link href="/privacy" className="text-brand-sky hover:underline">Privacy Policy</Link>{" "}
            and{" "}
            <Link href="/terms" className="text-brand-sky hover:underline">Terms &amp; Conditions</Link>.
          </span>
        </label>

        {error && <p className="text-sm text-red-400">{error}</p>}

        <button type="submit" disabled={loading} className="btn-primary w-full disabled:opacity-60">
          {loading ? "Creating account…" : "Create Account"}
        </button>
      </form>
    </AuthShell>
  );
}
