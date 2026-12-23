import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  ...(process.env.VERCEL ? {} : { output: "standalone", distDir: process.env.APP_SURFACE === "portal" ? ".next-portal" : process.env.APP_SURFACE === "website" ? ".next-website" : ".next" }),
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  outputFileTracingIncludes: { "/api/documents/[id]/export": ["./public/campbell-watermark.png"] },
};
export default nextConfig;
