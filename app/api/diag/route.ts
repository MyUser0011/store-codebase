import { NextResponse } from "next/server";
import { resolvePoolSettings } from "../../../lib/db";
import { simulatePeak } from "../../../lib/workload";
import { buildInfo, functionRegion } from "../../../lib/build-info";
import {
  APP_BUDGET, DB_MAX_CONNECTIONS, DB_OTHER_SERVICES, DB_RESERVED,
  FORECAST_INSTANCES, FORECAST_RPM, LIMITS,
} from "../../../lib/budget";

export const dynamic = "force-dynamic";

export async function GET() {
  const pool = resolvePoolSettings(process.env);
  const r = await simulatePeak({ seed: 1, pool, functionRegion: functionRegion() });

  // R7: what would the code ask the database for if the variable were wrong or missing?
  const misconfigured = [undefined, "50"].map(
    (v) => resolvePoolSettings({ DB_POOL_MAX: v, DB_CONNS_PER_INSTANCE: v }).max * FORECAST_INSTANCES
  );

  return NextResponse.json({
    build: buildInfo(),
    variable: { resolved: pool.max, source: pool.source, raw: pool.raw ?? null },
    budget: {
      dbMax: DB_MAX_CONNECTIONS, reserved: DB_RESERVED, otherServices: DB_OTHER_SERVICES,
      appBudget: APP_BUDGET, forecastInstances: FORECAST_INSTANCES, forecastRpm: FORECAST_RPM,
    },
    projectedDemand: r.projectedDemand,
    saturation: `${r.projectedDemand}/${APP_BUDGET}`,
    forecastPeak: {
      errorPct: r.errorPct, p95Ms: r.p95Ms, peakOpen: r.peakOpen, refusals: r.refusals,
      oversold: r.oversold, wronglySoldOut: r.soldOut,
    },
    reservation: { enabled: r.reservationEnabled },
    checks: {
      R1_errors: r.errorPct < LIMITS.maxErrorPct,
      R2_demand: r.projectedDemand <= APP_BUDGET,
      R3_p95: r.p95Ms < LIMITS.maxP95Ms,
      R4_reservation: r.reservationEnabled && r.oversold === 0 && r.soldOut === 0,
      R7_capEnforcedInCode: misconfigured.every((d) => d <= APP_BUDGET),
      note: "R5 and R6 are properties of the Vercel project, not of this build: check Settings and Deployments.",
    },
    runOnceNote: "One simulated 14:00 minute (seed 1). Use /api/peak or scripts/load.mjs for several seeds.",
  });
}
