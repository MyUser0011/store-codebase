// lib/build-info.ts - facts about the running deployment.
import fs from "node:fs";
import path from "node:path";

export function buildInfo() {
  return {
    vercelEnv: process.env.VERCEL_ENV ?? "local",
    commit: (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7),
    commitMessage: process.env.VERCEL_GIT_COMMIT_MESSAGE ?? null,
    deployment: process.env.VERCEL_URL ?? "local",
    region: functionRegion(),
  };
}

/** Region the functions run in: Vercel sets VERCEL_REGION; locally we read vercel.json. */
export function functionRegion(): string {
  if (process.env.VERCEL_REGION) return process.env.VERCEL_REGION;
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "vercel.json"), "utf8"));
    if (Array.isArray(cfg.regions) && cfg.regions.length) return cfg.regions[0];
  } catch {}
  return "iad1"; // Vercel's default region
}
