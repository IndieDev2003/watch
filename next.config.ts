import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["mongodb", "ioredis", "nodemailer"],
  turbopack: {
    resolveAlias: {
      webtorrent: "webtorrent/dist/webtorrent.min.js",
    },
  },
  webpack: (config) => {
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      webtorrent$: "webtorrent/dist/webtorrent.min.js",
    };
    return config;
  },
};

export default nextConfig;
