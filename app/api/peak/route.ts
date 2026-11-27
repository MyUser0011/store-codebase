import { NextRequest, NextResponse } from "next/server";
import { resolvePoolSettings } from "../../../lib/db";
import { simulatePeak } from "../../../lib/workload";
import { functionRegion } from "../../../lib/build-info";

export const dynamic = "force-dynamic";

// GET /api/peak?seed=3            one simulated 14:00 minute
// GET /api/peak?seed=3&poolEnv=50 same, pretending the pool variable were "50" ("unset" = missing)
export async function GET(req: NextRequest) {
  const seed = Number(req.nextUrl.searchParams.get("seed") ?? 1);
  const poolEnv = req.nextUrl.searchParams.get("poolEnv");
  const env: Record<string, string | undefined> = { ...process.env };
  if (poolEnv !== null) {
    const v = poolEnv === "unset" ? undefined : poolEnv;
    env.DB_POOL_MAX = v;
    env.DB_CONNS_PER_INSTANCE = v;
  }
  const pool = resolvePoolSettings(env);
  const result = await simulatePeak({ seed, pool, functionRegion: functionRegion() });
  return NextResponse.json({ seed, pool, ...result });
}
