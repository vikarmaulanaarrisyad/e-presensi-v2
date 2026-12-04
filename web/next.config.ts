import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Nonaktifkan image optimizer bawaan agar hemat RAM di Shared Hosting cPanel (CloudLinux)
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts"],
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
