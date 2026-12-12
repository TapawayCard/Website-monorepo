/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The app doesn't use next/image. Turning the optimizer off removes the
  // public /_next/image endpoint, which was an open image proxy for any https
  // host and is where several recent Next.js security advisories live.
  images: { unoptimized: true },
};

export default nextConfig;
