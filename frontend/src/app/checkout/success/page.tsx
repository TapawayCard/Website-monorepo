import type { Metadata } from "next";
import Link from "next/link";
import StoreNav from "@/components/store/StoreNav";
import { apiFetch } from "@/lib/api";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your order · TapAwayCards",
  robots: { index: false },
};

const SUPPORT_EMAIL = "aaryansaiyed5@gmail.com";

const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

type Summary = {
  ref: string;
  status: string;
  amountPaise: number;
  discountPaise: number;
  couponCode: string | null;
  proofReceived: boolean;
};

type Lookup =
  | { kind: "none" } // page opened without an order
  | { kind: "found"; order: Summary }
  | { kind: "notFound"; ref: string }
  | { kind: "unverified"; ref: string }; // couldn't check right now (API down / mid-deploy)

/*
  The page used to trust ?paid=&saved=&coupon= from its URL, so anyone could
  make it say "Order received - amount paid ₹1". Now it only takes the order
  id from the URL and shows details the server confirms.
*/
async function lookup(orderParam: string | undefined): Promise<Lookup> {
  const id = (orderParam || "").trim();
  if (!id) return { kind: "none" };
  const ref = id.slice(-8).toUpperCase();
  const { ok, status, data } = await apiFetch(`/orders/${encodeURIComponent(id)}/summary`);
  if (ok && data?.ref) return { kind: "found", order: data as Summary };
  if (status === 404 && data?.code === "ORDER_NOT_FOUND") return { kind: "notFound", ref };
  return { kind: "unverified", ref };
}

function Icon({ tone }: { tone: "ok" | "wait" | "muted" }) {
  const cls =
    tone === "ok"
      ? "bg-brand-sky/15 text-brand-sky"
      : tone === "wait"
        ? "bg-amber-300/15 text-amber-300"
        : "bg-white/10 text-white/70";
  return (
    <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${cls}`} aria-hidden>
      <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        {tone === "ok" ? (
          <path d="m5 12 5 5L20 7" />
        ) : tone === "wait" ? (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8v5M12 16h.01" />
          </>
        )}
      </svg>
    </div>
  );
}

function RefPill({ refCode }: { refCode: string }) {
  return (
    <p className="mt-4 inline-block rounded-full border border-white/15 px-4 py-2 text-sm">
      Order reference <span className="font-semibold text-brand-sky">#{refCode}</span>
    </p>
  );
}

function Support({ refCode }: { refCode?: string }) {
  const subject = encodeURIComponent(refCode ? `Order #${refCode}` : "My TapAwayCards order");
  return (
    <p className="mt-6 text-xs leading-relaxed text-white/55">
      Questions about your order or payment? Write to us at{" "}
      <a href={`mailto:${SUPPORT_EMAIL}?subject=${subject}`} className="text-brand-sky hover:underline">
        {SUPPORT_EMAIL}
      </a>
      {refCode ? " and mention your order reference." : "."}
    </p>
  );
}

function ProfileNudge() {
  return (
    <>
      <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
        <Link href="/signup" className="btn-primary">Set up your profile</Link>
        <Link href="/" className="btn-ghost !text-white">Back to home</Link>
      </div>
      <p className="mt-6 text-xs text-white/55">
        Your card opens your TapAwayCards profile, so you can set it up while we make the card.
        Already have an account?{" "}
        <Link href="/login" className="text-brand-sky hover:underline">Log in</Link>.
      </p>
    </>
  );
}

export default async function SuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const { order } = await searchParams;
  const result = await lookup(order);

  let body: React.ReactNode;

  if (result.kind === "found" && result.order.proofReceived) {
    const o = result.order;
    body = (
      <>
        <Icon tone="ok" />
        <h1 className="mt-6 text-3xl font-bold tracking-tight">Order received!</h1>
        <p className="mt-3 text-white/70">
          Thanks, we&apos;ve got your order and payment screenshot. Our team is verifying the
          payment now and will email you a confirmation shortly. Production starts right after,
          with estimated delivery in 5 to 10 business days.
        </p>
        <RefPill refCode={o.ref} />
        <p className="mt-3 text-sm text-white/70">
          Order total <span className="font-semibold text-white">{rupees(o.amountPaise)}</span>
          {o.discountPaise > 0 && (
            <span className="text-brand-sky">
              {" "}· {o.couponCode ? `${o.couponCode}, ` : ""}you saved {rupees(o.discountPaise)}
            </span>
          )}
        </p>
        <ProfileNudge />
        <p className="mt-4 text-xs text-white/55">
          Don&apos;t see the confirmation email? Please check your spam folder too.
        </p>
        <Support refCode={o.ref} />
      </>
    );
  } else if (result.kind === "found") {
    const o = result.order;
    body = (
      <>
        <Icon tone="wait" />
        <h1 className="mt-6 text-3xl font-bold tracking-tight">Waiting for your payment</h1>
        <p className="mt-3 text-white/70">
          We have your order, but we haven&apos;t received a payment screenshot for it yet. If
          you&apos;ve already paid, email us the screenshot with your order reference and
          we&apos;ll take it from there.
        </p>
        <RefPill refCode={o.ref} />
        <p className="mt-3 text-sm text-white/70">
          Amount due <span className="font-semibold text-white">{rupees(o.amountPaise)}</span>
        </p>
        <Support refCode={o.ref} />
        <div className="mt-8 flex justify-center">
          <Link href="/" className="btn-ghost !text-white">Back to home</Link>
        </div>
      </>
    );
  } else if (result.kind === "unverified") {
    // Couldn't reach the order service just now. Don't show amounts we can't
    // confirm, but don't alarm a buyer who has just checked out either.
    body = (
      <>
        <Icon tone="ok" />
        <h1 className="mt-6 text-3xl font-bold tracking-tight">Thanks for your order</h1>
        <p className="mt-3 text-white/70">
          If you&apos;ve just completed checkout, your order and payment screenshot are with our
          team. We&apos;ll email you a confirmation once the payment is verified.
        </p>
        <RefPill refCode={result.ref} />
        <ProfileNudge />
        <Support refCode={result.ref} />
      </>
    );
  } else if (result.kind === "notFound") {
    body = (
      <>
        <Icon tone="muted" />
        <h1 className="mt-6 text-3xl font-bold tracking-tight">We couldn&apos;t find that order</h1>
        <p className="mt-3 text-white/70">
          This link doesn&apos;t match an order. If you placed one, check the confirmation email
          we sent you, or get in touch and we&apos;ll look it up.
        </p>
        <Support />
        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          <Link href="/product" className="btn-primary">Shop cards</Link>
          <Link href="/" className="btn-ghost !text-white">Back to home</Link>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <Icon tone="muted" />
        <h1 className="mt-6 text-3xl font-bold tracking-tight">No order to show</h1>
        <p className="mt-3 text-white/70">
          This page confirms an order once you&apos;ve completed checkout and uploaded your
          payment screenshot.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          <Link href="/cart" className="btn-primary">Go to cart</Link>
          <Link href="/product" className="btn-ghost !text-white">Shop cards</Link>
        </div>
        <Support />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-navy-950 text-white">
      <StoreNav />
      <main className="mx-auto max-w-lg px-5 py-20 text-center">{body}</main>
    </div>
  );
}
