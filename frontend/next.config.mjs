import path from "node:path";
import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Monorepo: trace server files from the repo root (where the one
  // package-lock.json lives) rather than letting Next guess.
  outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), ".."),
  reactStrictMode: true,
  // The app doesn't use next/image. Turning the optimizer off removes the
  // public /_next/image endpoint, which was an open image proxy for any https
  // host and is where several recent Next.js security advisories live.
  images: { unoptimized: true },
};

export default nextConfig;
