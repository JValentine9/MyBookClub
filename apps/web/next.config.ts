import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function configure(phase: string): NextConfig {
  const config: NextConfig = {
    agentRules: false,
    experimental: { agentUpgrade: false },
  };

  if (phase !== PHASE_DEVELOPMENT_SERVER) {
    return config;
  }

  const previewHostname = process.env.CODE_SERVER_PREVIEW_HOSTNAME;

  return {
    ...config,
    basePath: process.env.CODE_SERVER_PREVIEW_BASE_PATH || "",
    allowedDevOrigins: previewHostname ? [previewHostname] : [],
  };
}
