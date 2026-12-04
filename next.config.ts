import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  serverExternalPackages: ["pg"],
  images: { qualities: [75, 80] },
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
