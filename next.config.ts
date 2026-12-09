import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-parse", "mongoose", "web-push"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
