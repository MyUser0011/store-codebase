#!/usr/bin/env node
// scripts/load.mjs - replay the 14:00 profile against any deployment URL.
//
//   node scripts/load.mjs https://store-git-fix-xyz.vercel.app
//   node scripts/load.mjs <url> --runs 5
//   node scripts/load.mjs <url> --pool-env 50        # R7: pretend the variable is "50"
//   node scripts/load.mjs <url> --pool-env unset     # R7: pretend the variable is missing
//   node scripts/load.mjs <url> --bypass <token>     # Deployment Protection bypass secret
//
// Each run asks the deployment to simulate one 14:00 minute with its own code
// and settings, then checks the result against R1-R4 (R7 with --pool-env).

const args = process.argv.slice(2);
const base = (args[0] || "").replace(/\/$/, "");
if (!base.startsWith("http")) {
  console.error("usage: node scripts/load.mjs <deployment-url> [--runs N] [--pool-env V] [--bypass TOKEN]");
  process.exit(2);
}
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
const runs = Number(opt("--runs", 5));
const poolEnv = opt("--pool-env", null);
const bypass = opt("--bypass", null);
const headers = bypass ? { "x-vercel-protection-bypass": bypass } : {};

const LIMITS = { errorPct: 0.5, p95Ms: 800, budget: 90 };

async function get(path) {
  const res = await fetch(base + path, { headers });
  if (!res.ok) {
    const hint = res.status === 401 ? " (Deployment Protection is on: pass --bypass <token>)" : "";
    throw new Error(`${path} -> HTTP ${res.status}${hint}`);
  }
  return res.json();
}

const results = [];
for (let seed = 1; seed <= runs; seed++) {
  const q = `/api/peak?seed=${seed}` + (poolEnv !== null ? `&poolEnv=${encodeURIComponent(poolEnv)}` : "");
  const r = await get(q);
  results.push(r);
  console.log(
    `run ${seed}: errors ${String(r.errorPct).padStart(5)}%  p95 ${String(r.p95Ms).padStart(5)} ms  ` +
      `demand ${r.projectedDemand}/${LIMITS.budget}  db accepted ${r.peakOpen}  refused ${r.refusals}  ` +
      `oversold ${r.oversold}  wrongly sold out ${r.soldOut}  reservation ${r.reservationEnabled ? "on" : "off"}`
  );
}

const max = (k) => Math.max(...results.map((r) => r[k]));
const worst = {
  errorPct: max("errorPct"),
  p95Ms: max("p95Ms"),
  demand: results[0].projectedDemand,
  stockLeak: Math.max(...results.map((r) => r.oversold + r.soldOut)),
  reservation: results.every((r) => r.reservationEnabled),
};
const verdict = (ok) => (ok ? "pass" : "FAIL");
console.log("\nworst case over", runs, "runs" + (poolEnv !== null ? ` (pool variable pretended: ${poolEnv})` : ""));
console.log(`  R1 errors < ${LIMITS.errorPct}%        ${verdict(worst.errorPct < LIMITS.errorPct)}  (${worst.errorPct}%)`);
console.log(`  R2 demand <= ${LIMITS.budget}          ${verdict(worst.demand <= LIMITS.budget)}  (${worst.demand})`);
console.log(`  R3 p95 < ${LIMITS.p95Ms} ms          ${verdict(worst.p95Ms < LIMITS.p95Ms)}  (${worst.p95Ms} ms)`);
console.log(`  R4 reservation, no stock leak  ${verdict(worst.reservation && worst.stockLeak === 0)}  (reservation ${worst.reservation ? "on" : "off"}, leak ${worst.stockLeak})`);

try {
  const c = await get("/api/checkout");
  console.log(`\nsingle checkout: ${c.ok ? "ok" : "FAILED"}  reserved=${c.result?.reserved ?? false}  ${c.ms ?? "-"} ms  stock ${c.stockBefore} -> ${c.stockAfter}`);
} catch (e) {
  console.log("\nsingle checkout:", e.message);
}

const failed = !(worst.errorPct < LIMITS.errorPct && worst.demand <= LIMITS.budget && worst.p95Ms < LIMITS.p95Ms && worst.reservation && worst.stockLeak === 0);
process.exit(failed ? 1 : 0);
