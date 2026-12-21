import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { adminGateDecision } from "./src/lib/admin-gate";

/**
 * Production deployments opt in to admin routes through ADMIN_AUTH_READY
 * at build time. The Next.js phase determines whether this is a development
 * build. Admin pages and actions require an authenticated admin session.
 */
export default function config(phase: string): NextConfig {
  const decision = adminGateDecision({
    nodeEnv: phase === PHASE_DEVELOPMENT_SERVER ? "development" : "production",
    adminAuthReady: process.env.ADMIN_AUTH_READY,
  });
  const base = ["tsx", "ts", "jsx", "js"];
  return {
    pageExtensions: decision === "allow" ? ["admin.tsx", ...base] : base,
  };
}
