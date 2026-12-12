"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import StoreNav from "@/components/store/StoreNav";
import CookieConsent from "@/components/store/CookieConsent";
import { useCart } from "@/components/store/CartProvider";
import { CARDS, UPI_ID, rupees, summarize } from "@/lib/catalog";

function compressImage(file: File, maxDim = 1400, quality = 0.9): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("no canvas"));
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("bad image"));
    };
    img.src = url;
  });
}

const label = "mb-1.5 block text-xs font-medium text-white/55";

export default function CheckoutPage() {
  const router = useRouter();
  const { items, ready, subtotalPaise, clear } = useCart();

  const [step, setStep] = useState<"details" | "payment">("details");
  const [f, setF] = useState({
    name: "", email: "", phone: "",
    line1: "", line2: "", city: "", state: "", pincode: "", country: "India",
  });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState<
    { code: string; label: string; discountPaise: number; totalPaise: number } | null
  >(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponMsg, setCouponMsg] = useState("");

  const [orderId, setOrderId] = useState("");
  const [amountPaise, setAmountPaise] = useState(0);
  const [savedPaise, setSavedPaise] = useState(0);
  const [savedCoupon, setSavedCoupon] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [proofData, setProofData] = useState<string | undefined>();
  const [proofErr, setProofErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  const upiLink = orderId
    ? `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent("TapAwayCards")}&am=${(amountPaise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(
        `TapAwayCards order ${orderId.slice(-8).toUpperCase()}`
      )}`
    : "";

  /* Ask the backend to reprice the current cart with a code and return the
     authoritative discount. Returns null for an empty code, throws on a bad one. */
  async function validateCoupon(raw: string) {
    const code = raw.trim().toUpperCase();
    if (!code) return null;
    const res = await fetch("/api/orders/validate-coupon", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, items }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not check that coupon");
    return data as {
      code: string; label: string;
      subtotalPaise: number; discountPaise: number; totalPaise: number;
    };
  }

  async function onApplyCoupon() {
    setCouponMsg("");
    setError("");
    if (!coupon.trim()) return;
    setCouponBusy(true);
    try {
      const data = await validateCoupon(coupon);
      if (data) {
        setApplied({
          code: data.code, label: data.label,
          discountPaise: data.discountPaise, totalPaise: data.totalPaise,
        });
        setCoupon(data.code);
        setCouponMsg(`${data.code} applied — ${data.label}.`);
      }
    } catch (err) {
      setApplied(null);
      setCouponMsg(err instanceof Error ? err.message : "Could not check that coupon");
    } finally {
      setCouponBusy(false);
    }
  }

  function removeCoupon() {
    setApplied(null);
    setCoupon("");
    setCouponMsg("");
  }

  async function createOrder(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!consent) return setError("Please accept the Terms and Privacy Policy.");
    if (items.length === 0) return setError("Your cart is empty.");
    setBusy(true);
    try {
      // Re-check the coupon right before ordering so a stale/invalid code is
      // caught here rather than silently dropped.
      let couponCode: string | undefined;
      if (coupon.trim()) {
        const data = await validateCoupon(coupon);
        if (data) {
          couponCode = data.code;
          setApplied({
            code: data.code, label: data.label,
            discountPaise: data.discountPaise, totalPaise: data.totalPaise,
          });
        }
      }

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          couponCode,
          buyer: { name: f.name, email: f.email, phone: f.phone },
          address: {
            line1: f.line1, line2: f.line2, city: f.city,
            state: f.state, pincode: f.pincode, country: f.country,
          },
          consent: true,
        }),
      });
      const order = await res.json();
      if (!res.ok) throw new Error(order.error || "Could not create your order");

      setOrderId(order.orderId);
      setAmountPaise(order.amountPaise);
      setSavedPaise(order.discountPaise || 0);
      setSavedCoupon(order.couponCode || "");

      const link = `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent("TapAwayCards")}&am=${(order.amountPaise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(
        `TapAwayCards order ${order.orderId.slice(-8).toUpperCase()}`
      )}`;
      const qrDataUrl = await QRCode.toDataURL(link, { width: 320, margin: 2, color: { dark: "#0a1024", light: "#ffffff" } });
      setQr(qrDataUrl);

      setStep("payment");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function onUploadProof(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setProofErr("");
    if (!file.type.startsWith("image/")) return setProofErr("Please choose an image file.");
    if (file.size > 12 * 1024 * 1024) return setProofErr("Image must be under 12MB.");
    try {
      setProofData(await compressImage(file));
    } catch {
      setProofErr("Could not process that image.");
    }
  }

  function copyUpi() {
    navigator.clipboard?.writeText(UPI_ID).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  async function submitProof() {
    setError("");
    if (!proofData) return setError("Please upload a screenshot of your payment.");
    setBusy(true);
    try {
      const res = await fetch("/api/orders/payment-proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, proofData }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not submit your payment proof");
      clear();
      const q = new URLSearchParams({ order: orderId, paid: String(amountPaise) });
      if (savedPaise > 0) q.set("saved", String(savedPaise));
      if (savedCoupon) q.set("coupon", savedCoupon);
      router.push(`/checkout/success?${q.toString()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  if (ready && items.length === 0 && step === "details") {
    return (
      <div className="min-h-screen bg-navy-950 text-white">
        <StoreNav />
        <div className="mx-auto max-w-md px-5 py-24 text-center">
          <p className="text-white/60">Your cart is empty.</p>
          <Link href="/product" className="btn-primary mt-6 inline-flex">Design your card</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-950 text-white">
      <StoreNav />
      <CookieConsent />

      <div className="mx-auto max-w-5xl px-5 py-8">
        <h1 className="text-3xl font-bold tracking-tight">Checkout</h1>

        {step === "details" ? (
          <form onSubmit={createOrder} className="mt-8 grid gap-8 lg:grid-cols-[1.3fr_0.7fr]">
            {/* details */}
            <div className="space-y-6">
              <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <h2 className="text-sm font-semibold">Your details</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="co-name" className={label}>Full name</label>
                    <input id="co-name" autoComplete="name" required className="field" value={f.name} onChange={set("name")} placeholder="Your name" />
                  </div>
                  <div>
                    <label htmlFor="co-email" className={label}>Email</label>
                    <input id="co-email" autoComplete="email" inputMode="email" autoCapitalize="none" required type="email" className="field" value={f.email} onChange={set("email")} placeholder="you@email.com" />
                  </div>
                  <div>
                    <label htmlFor="co-phone" className={label}>Phone</label>
                    <input id="co-phone" type="tel" autoComplete="tel" inputMode="tel" required className="field" value={f.phone} onChange={set("phone")} placeholder="+91 …" />
                  </div>
                </div>
              </section>

              <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <h2 className="text-sm font-semibold">Shipping address</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="co-line1" className={label}>Address line 1</label>
                    <input id="co-line1" autoComplete="address-line1" required className="field" value={f.line1} onChange={set("line1")} placeholder="House / flat, street" />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="co-line2" className={label}>Address line 2 (optional)</label>
                    <input id="co-line2" autoComplete="address-line2" className="field" value={f.line2} onChange={set("line2")} placeholder="Area, landmark" />
                  </div>
                  <div>
                    <label htmlFor="co-city" className={label}>City</label>
                    <input id="co-city" autoComplete="address-level2" required className="field" value={f.city} onChange={set("city")} />
                  </div>
                  <div>
                    <label htmlFor="co-state" className={label}>State</label>
                    <input id="co-state" autoComplete="address-level1" required className="field" value={f.state} onChange={set("state")} />
                  </div>
                  <div>
                    <label htmlFor="co-pincode" className={label}>PIN code</label>
                    <input id="co-pincode" autoComplete="postal-code" inputMode="numeric" required className="field" value={f.pincode} onChange={set("pincode")} />
                  </div>
                  <div>
                    <label htmlFor="co-country" className={label}>Country</label>
                    <input id="co-country" autoComplete="country-name" required className="field" value={f.country} onChange={set("country")} />
                  </div>
                </div>
              </section>

              <label className="flex items-start gap-3 text-sm text-white/70">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
                <span>
                  I agree to the{" "}
                  <Link href="/terms" className="text-brand-sky hover:underline">Terms &amp; Conditions</Link> and{" "}
                  <Link href="/privacy" className="text-brand-sky hover:underline">Privacy Policy</Link>.
                </span>
              </label>

              {error && <p className="text-sm text-red-400">{error}</p>}
            </div>

            {/* summary */}
            <div className="lg:sticky lg:top-24 lg:h-fit">
              <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <h2 className="text-sm font-semibold">Order summary</h2>
                <div className="mt-4 space-y-3">
                  {items.map((it) => (
                    <div key={it.id} className="flex justify-between gap-3 text-sm">
                      <span className="text-white/70">
                        {CARDS.find((c) => c.key === it.cardType)?.name.replace(" NFC Card", "")} × {it.qty}
                        <span className="block text-xs text-white/40">{summarize(it)}</span>
                      </span>
                    </div>
                  ))}
                </div>
                {/* coupon code */}
                <div className="mt-4 border-t border-white/10 pt-4">
                  {applied ? (
                    <div className="flex items-start justify-between gap-3 text-sm">
                      <span className="text-brand-sky">
                        {applied.code} applied
                        <span className="block text-xs text-white/40">{applied.label}</span>
                      </span>
                      <button
                        type="button"
                        onClick={removeCoupon}
                        className="shrink-0 text-white/40 hover:text-red-300"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        className="field"
                        placeholder="Coupon code"
                        value={coupon}
                        onChange={(e) => setCoupon(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            onApplyCoupon();
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={onApplyCoupon}
                        disabled={couponBusy || !coupon.trim()}
                        className="shrink-0 rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white/85 hover:text-white disabled:opacity-50"
                      >
                        {couponBusy ? "…" : "Apply"}
                      </button>
                    </div>
                  )}
                  {couponMsg && (
                    <p className={`mt-1.5 text-xs ${applied ? "text-brand-sky" : "text-red-400"}`}>
                      {couponMsg}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-1.5 border-t border-white/10 pt-4">
                  {applied && (
                    <>
                      <div className="flex items-center justify-between text-sm text-white/60">
                        <span>Subtotal</span>
                        <span>{rupees(subtotalPaise)}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm text-brand-sky">
                        <span>Discount ({applied.code})</span>
                        <span>−{rupees(applied.discountPaise)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between text-lg font-bold">
                    <span>Total</span>
                    <span>{rupees(applied ? applied.totalPaise : subtotalPaise)}</span>
                  </div>
                </div>
                <button type="submit" disabled={busy} className="btn-primary mt-6 w-full disabled:opacity-60">
                  {busy ? "Please wait…" : "Continue to payment"}
                </button>
                <p className="mt-3 text-center text-xs text-white/40">
                  You'll pay via UPI on the next step and upload your payment screenshot.
                </p>
              </div>
            </div>
          </form>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1fr]">
            {/* pay */}
            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 text-center">
              <h2 className="text-sm font-semibold">Pay via UPI</h2>
              <p className="mt-1 text-3xl font-bold text-brand-sky">{rupees(amountPaise)}</p>
              {savedPaise > 0 && (
                <p className="mt-1 text-xs text-brand-sky">
                  {savedCoupon ? `${savedCoupon} applied — ` : ""}you saved {rupees(savedPaise)}
                </p>
              )}

              {qr && (
                <div className="mx-auto mt-4 w-fit rounded-2xl bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qr} alt="UPI QR code" className="h-48 w-48" />
                </div>
              )}
              <p className="mt-3 text-xs text-white/50">Scan with any UPI app, or pay directly to:</p>

              <button
                type="button"
                onClick={copyUpi}
                className="mt-2 inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm font-medium hover:border-white/30"
              >
                {UPI_ID}
                <span className="text-brand-sky">{copied ? "Copied ✓" : "Copy"}</span>
              </button>

              <a href={upiLink} className="btn-primary mt-4 w-full sm:hidden">
                Open in UPI app
              </a>

              <p className="mt-4 text-xs text-white/40">
                Order reference: <span className="font-semibold">#{orderId.slice(-8).toUpperCase()}</span> — mention this in the payment note if possible.
              </p>
            </div>

            {/* upload proof */}
            <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
              <h2 className="text-sm font-semibold">Upload payment screenshot</h2>
              <p className="mt-1 text-xs text-white/50">
                After paying, upload a screenshot of the successful transaction. Our team will
                verify it and confirm your order by email.
              </p>

              <div className="mt-4">
                {proofData ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={proofData} alt="Payment proof" className="max-h-64 w-full rounded-2xl border border-white/10 object-contain" />
                ) : (
                  <div className="flex h-40 items-center justify-center rounded-2xl border border-dashed border-white/15 text-sm text-white/40">
                    No screenshot uploaded yet
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white/85 hover:text-white"
                >
                  {proofData ? "Change screenshot" : "Upload screenshot"}
                </button>
                {proofData && (
                  <button
                    type="button"
                    onClick={() => setProofData(undefined)}
                    className="rounded-full px-3 py-2 text-sm text-white/55 hover:text-red-300"
                  >
                    Remove
                  </button>
                )}
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onUploadProof} />
              </div>
              {proofErr && <p className="mt-1.5 text-xs text-red-400">{proofErr}</p>}
              {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

              <button
                type="button"
                onClick={submitProof}
                disabled={busy || !proofData}
                className="btn-primary mt-6 w-full disabled:opacity-60"
              >
                {busy ? "Submitting…" : "I've paid — submit proof"}
              </button>
              <button
                type="button"
                onClick={() => setStep("details")}
                className="mt-2 w-full text-center text-xs text-white/40 hover:text-white/70"
              >
                ← Back to details
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
