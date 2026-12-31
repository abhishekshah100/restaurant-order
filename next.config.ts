import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  // Hide the Next.js dev badge: it covers in-page controls (e.g. sheet steppers) while testing.
  devIndicators: false,
  // Each page loads its own styles, not every page's (ADR-135). Load order: docs/architecture.md.
  experimental: { cssChunking: 'graph' },
};

export default nextConfig;
