import Link from "next/link";
import Logo from "@/components/ui/Logo";

export default function Footer() {
  return (
    <footer className="relative px-6 pb-10 pt-20 text-white">
      <div className="mx-auto max-w-6xl">
        <div className="glass-strong rounded-[2rem] p-10 sm:p-14">
          <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
            <div>
              <Logo className="text-white" />
              <p className="mt-4 max-w-xs text-sm text-white/60">
                Tap once. Connect instantly. Stay updated forever.
                Smart, sustainable, NFC-powered digital visiting cards.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/product" className="btn-primary !px-5 !py-2.5 !text-sm">
                  Get Your Card
                </Link>
                <Link href="/login" className="btn-ghost !px-5 !py-2.5 !text-sm !text-white">
                  Log in
                </Link>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-semibold uppercase tracking-wide text-white/50">
                Explore
              </h4>
              <ul className="mt-4 space-y-2 text-sm text-white/75">
                <li><a href="#why" className="hover:text-white">Why TapAwayCards</a></li>
                <li><a href="#how" className="hover:text-white">How it works</a></li>
                <li><a href="#cards" className="hover:text-white">Cards</a></li>
                <li><a href="#pricing" className="hover:text-white">Pricing</a></li>
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold uppercase tracking-wide text-white/50">
                Contact
              </h4>
              <ul className="mt-4 space-y-2 text-sm text-white/75">
                <li><a href="mailto:aaryansaiyed5@gmail.com" className="hover:text-white">aaryansaiyed5@gmail.com</a></li>
                <li>
                  <a href="https://wa.me/919820117283" target="_blank" rel="noopener noreferrer" className="hover:text-white">
                    WhatsApp: +91 98201 17283
                  </a>
                </li>
                <li>Mon to Sat · 10AM to 7PM</li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-white/45 sm:flex-row">
            <p>© {new Date().getFullYear()} Tapawaycard. All rights reserved. · Founded by Aaryan Saiyed.</p>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/terms" className="hover:text-white">Terms &amp; Conditions</Link>
              <Link href="/privacy" className="hover:text-white">Privacy Policy</Link>
              <Link href="/product" className="hover:text-white">Shop</Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
