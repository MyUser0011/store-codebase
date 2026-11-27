// scripts/sim.ts - run the 14:00 peak locally, no deploy needed.
//   pnpm sim                         resolve settings from process.env
//   pnpm sim --env DB_POOL_MAX=2     override variables for this run
//   pnpm sim --region fra1 --runs 5  override function region / number of seeds
import { resolvePoolSettings } from "../lib/db";
import { simulatePeak } from "../lib/workload";
import { functionRegion } from "../lib/build-info";
import { APP_BUDGET, LIMITS } from "../lib/budget";

const args = process.argv.slice(2);
const env: Record<string, string | undefined> = { ...process.env };
let region = functionRegion();
let runs = 3;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--env") {
    const [k, v] = args[++i].split("=");
    env[k] = v === "unset" ? undefined : v;
  } else if (args[i] === "--region") region = args[++i];
  else if (args[i] === "--runs") runs = Number(args[++i]);
}

async function main() {
  const pool = resolvePoolSettings(env);
  console.log(`pool: ${JSON.stringify(pool)}  region: ${region}`);
  let worst = { errorPct: 0, p95Ms: 0, projectedDemand: 0, oversold: 0 };
  for (let seed = 1; seed <= runs; seed++) {
    const r = await simulatePeak({ seed, pool, functionRegion: region });
    console.log(
      `seed ${seed}: errors ${r.errorPct}%  p95 ${r.p95Ms}ms  demand ${r.projectedDemand}/${APP_BUDGET}` +
        `  open ${r.peakOpen}  refused ${r.refusals}  oversold ${r.oversold}  wrongly-sold-out ${r.soldOut}  reservation ${r.reservationEnabled ? "on" : "off"}`
    );
    worst = {
      errorPct: Math.max(worst.errorPct, r.errorPct),
      p95Ms: Math.max(worst.p95Ms, r.p95Ms),
      projectedDemand: r.projectedDemand,
      oversold: Math.max(worst.oversold, r.oversold + r.soldOut),
    };
  }
  const r4 = worst.oversold === 0;
  console.log(
    `R1 ${worst.errorPct < LIMITS.maxErrorPct ? "pass" : "FAIL"}  R2 ${worst.projectedDemand <= APP_BUDGET ? "pass" : "FAIL"}` +
      `  R3 ${worst.p95Ms < LIMITS.maxP95Ms ? "pass" : "FAIL"}  R4(stock) ${r4 ? "pass" : "FAIL"}`
  );
}
main();
