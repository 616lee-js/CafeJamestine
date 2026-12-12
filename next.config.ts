import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Orders became Cafe (December 2026). Query strings (?session=…) carry over on their own.
      { source: "/admin/orders", destination: "/admin/cafe", permanent: false },
    ];
  },
};

export default nextConfig;
