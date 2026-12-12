"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

const KEY = "tapaway_cookie_consent";

export default function CookieConsent() {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) setShow(true);
    } catch {
      /* ignore */
    }
  }, []);

  // While the banner is up, pad the bottom of the page by its height so it
  // never sits on top of content you need (e.g. the Add to cart / Buy now
  // buttons) - you can always scroll that content above it.
  useEffect(() => {
    if (!show || !ref.current) return;
    const el = ref.current;
    const apply = () => {
      document.body.style.paddingBottom = `${el.offsetHeight + 16}px`;
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.body.style.paddingBottom = "";
    };
  }, [show]);

  function decide(value: "accepted" | "declined") {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* ignore */
    }
    setShow(false);
  }

  if (!show) return null;

  return (
    <div
      ref={ref}
      role="region"
      aria-label="Cookie preferences"
      className="fixed inset-x-3 bottom-3 z-50 sm:inset-x-auto sm:left-5 sm:bottom-5 sm:max-w-sm"
    >
      <div
        className="glass-strong flex items-center gap-3 rounded-2xl p-3.5 text-white shadow-2xl sm:flex-col sm:items-start sm:p-4"
        style={{ ["--glass-border" as string]: "rgba(255,255,255,0.14)" }}
      >
        <p className="text-xs leading-relaxed text-white/80 sm:text-sm">
          We use cookies and local storage to keep your cart.{" "}
          <Link href="/privacy" className="font-medium text-brand-sky underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
        </p>
        <div className="flex shrink-0 gap-1.5 sm:self-end">
          <button
            onClick={() => decide("declined")}
            className="min-h-[44px] rounded-full px-3.5 text-sm font-medium text-white/75 hover:text-white"
          >
            Decline
          </button>
          <button onClick={() => decide("accepted")} className="btn-primary min-h-[44px] !px-4 !py-2 !text-sm">
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
