import type { NextConfig } from "next";

const projectRoot = process.cwd();

const nextConfig: NextConfig = {
  turbopack: { root: projectRoot },
  outputFileTracingRoot: projectRoot,
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
