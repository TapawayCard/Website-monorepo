"use client";

import { useEffect, useState, type ReactNode } from "react";

/*
  Scroll-driven theme engine.
  The page opens dark (hero), switches to a warm light for the showcase,
  card range and pricing, then returns to dark for the rest.

  Sections opt into the light theme with data-theme="light". The theme flips
  when such a section crosses the middle of the viewport, and background,
  text and surface tokens all change together with one short fade. (It used
  to interpolate colours across a long stretch of scroll, which left whole
  sections - pricing included - in a grey-on-grey state that was hard to read.)
*/
export default function Experience({ children }: { children: ReactNode }) {
  const [light, setLight] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const mid = window.innerHeight / 2;
      const isLight = [...document.querySelectorAll<HTMLElement>('[data-theme="light"]')].some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= mid && r.bottom >= mid;
      });
      setLight(isLight);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <main
      data-light={light}
      style={{
        backgroundColor: light ? "#f4f1e8" : "#0a1122",
        color: light ? "#111a2b" : "#e9eef7",
      }}
      className="relative min-h-screen w-full overflow-x-clip transition-colors duration-500 ease-out motion-reduce:transition-none"
    >
      {children}
    </main>
  );
}
