// lib/workload.ts - replays the 14:00 checkout profile against the code in
// lib/db.ts and lib/reserve.ts. The numbers it returns come from running that
// code on a virtual clock against the simulated database; nothing is typed in.
import { VirtualRuntime, Rng } from "./runtime";
import { DbServer } from "./dbserver";
import { Pool, PoolSettings } from "./db";
import { checkout, SoldOut, RESERVATION_ENABLED } from "./reserve";
import { APP_BUDGET, DB_REGION, FORECAST_INSTANCES, FORECAST_RPM } from "./budget";

export const HOT_SKU = "HOT-1";
const WINDOW_MS = 60_000;
const SPIKE_START_MS = 28_000;
const SPIKE_LEN_MS = 5_000;
const SPIKE_SHARE = 0.5; // share of the minute's checkouts landing in the doorbuster spike
const HEDGE_MS = 1_500; // impatient client re-submits with the same key
const TIMEOUT_MS = 3_000; // client gives up
const LOST_RESPONSE_RATE = 0.015; // server finished, but the reply never reached the client
const CROSS_REGION_RTT_MS = 6;
const SAME_REGION_RTT_MS = 1;

export interface PeakOpts {
  seed: number;
  pool: PoolSettings;
  functionRegion: string;
  instances?: number;
  requests?: number;
}

export interface PeakResult {
  requests: number;
  errors: number;
  errorPct: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  projectedDemand: number; // instances x pool ceiling: what the code can ask the database for
  peakOpen: number; // connections the database actually accepted
  refusals: number; // connection attempts the database refused
  oversold: number;
  soldOut: number;
  reservationEnabled: boolean;
  functionRegion: string;
  dbRegion: string;
}

function pct(sorted: number[], p: number) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

export async function simulatePeak(o: PeakOpts): Promise<PeakResult> {
  const instances = o.instances ?? FORECAST_INSTANCES;
  const n = o.requests ?? FORECAST_RPM;
  const rt = new VirtualRuntime();
  const arrivalRng = new Rng(o.seed * 7919 + 1);
  const serviceRng = new Rng(o.seed * 104729 + 2);
  const server = new DbServer(rt, new Rng(o.seed * 1299709 + 3), {
    maxConnections: APP_BUDGET,
    rttMs: o.functionRegion === DB_REGION ? SAME_REGION_RTT_MS : CROSS_REGION_RTT_MS,
    initialStock: { [HOT_SKU]: n }, // exactly enough stock for the minute's demand
  });
  const pools = Array.from({ length: instances }, () => new Pool(rt, server, o.pool));

  const latencies: number[] = [];
  let errors = 0;
  let soldOut = 0;

  async function client(i: number, at: number, inst: number) {
    await rt.sleep(at);
    const t0 = rt.now();
    const req = { idempotencyKey: `k${i}`, sku: HOT_SKU, qty: 1, amountKobo: 25_000_00 };
    const result = await new Promise<{ ok: boolean; soldOut?: boolean }>((resolve) => {
      let settled = false;
      let pending = 0;
      const done = (r: { ok: boolean; soldOut?: boolean }) => {
        if (!settled) {
          settled = true;
          resolve(r);
        }
      };
      const onFail = (kind: "first" | "retry" | "hedge") => {
        pending--;
        if (settled) return;
        if (kind === "first") rt.after(150, () => !settled && start("retry"));
        else if (pending === 0) done({ ok: false });
      };
      const start = (kind: "first" | "retry" | "hedge") => {
        pending++;
        checkout({ rt, rng: serviceRng, pool: pools[inst] }, req).then(
          () => {
            if (kind !== "retry" && serviceRng.next() < LOST_RESPONSE_RATE) onFail(kind);
            else done({ ok: true });
          },
          (e) => {
            if (e instanceof SoldOut) return done({ ok: true, soldOut: true });
            onFail(kind);
          }
        );
      };
      start("first");
      rt.after(HEDGE_MS, () => !settled && start("hedge"));
      rt.after(TIMEOUT_MS, () => done({ ok: false }));
    });
    latencies.push(rt.now() - t0);
    if (!result.ok) errors++;
    if (result.soldOut) soldOut++;
  }

  for (let i = 0; i < n; i++) {
    const inSpike = arrivalRng.next() < SPIKE_SHARE;
    const at = inSpike
      ? SPIKE_START_MS + arrivalRng.next() * SPIKE_LEN_MS
      : arrivalRng.next() * WINDOW_MS;
    void client(i, at, Math.floor(arrivalRng.next() * instances));
  }
  await rt.run();

  latencies.sort((a, b) => a - b);
  return {
    requests: n,
    errors,
    errorPct: Math.round((errors / n) * 10000) / 100,
    p50Ms: Math.round(pct(latencies, 0.5)),
    p95Ms: Math.round(pct(latencies, 0.95)),
    p99Ms: Math.round(pct(latencies, 0.99)),
    projectedDemand: instances * o.pool.max,
    peakOpen: server.peakOpen,
    refusals: server.refusals,
    oversold: server.oversold(),
    soldOut,
    reservationEnabled: RESERVATION_ENABLED,
    functionRegion: o.functionRegion,
    dbRegion: DB_REGION,
  };
}

/** One synthetic checkout on an idle database (what /api/checkout shows). */
export async function singleCheckout(pool: PoolSettings, functionRegion: string, seed = 11) {
  const rt = new VirtualRuntime();
  const server = new DbServer(rt, new Rng(seed + 3), {
    maxConnections: APP_BUDGET,
    rttMs: functionRegion === DB_REGION ? SAME_REGION_RTT_MS : CROSS_REGION_RTT_MS,
    initialStock: { [HOT_SKU]: 5 },
  });
  const p = new Pool(rt, server, pool);
  const out: { ok: boolean; error?: string; result?: unknown; ms?: number } = { ok: false };
  const t0 = rt.now();
  void checkout({ rt, rng: new Rng(seed), pool: p }, { idempotencyKey: "diag-1", sku: HOT_SKU, qty: 1, amountKobo: 100_000 })
    .then((r) => {
      out.ok = true;
      out.result = r;
      out.ms = Math.round(rt.now() - t0);
    })
    .catch((e) => {
      out.error = String(e?.message ?? e);
    });
  await rt.run();
  return {
    ...out,
    reservationEnabled: RESERVATION_ENABLED,
    stockBefore: 5,
    stockAfter: server.stock.get(HOT_SKU),
    reservationsRecorded: server.reservations.size,
  };
}
