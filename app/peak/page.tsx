import { resolvePoolSettings } from "../../lib/db";
import { simulatePeak, PeakResult } from "../../lib/workload";
import { buildInfo, functionRegion } from "../../lib/build-info";
import { APP_BUDGET, LIMITS } from "../../lib/budget";

export const dynamic = "force-dynamic";
const RUNS = 5;

const cell = { border: "1px solid #bbb", padding: "6px 10px", textAlign: "left" as const };
const verdict = (ok: boolean) => (
  <b style={{ color: ok ? "#127a3d" : "#b3261e" }}>{ok ? "pass" : "FAIL"}</b>
);

export default async function Peak({
  searchParams,
}: {
  searchParams: Promise<{ poolEnv?: string }>;
}) {
  const { poolEnv } = await searchParams;
  const env: Record<string, string | undefined> = { ...process.env };
  const pretending = poolEnv !== undefined && poolEnv !== "";
  if (pretending) {
    const v = poolEnv === "unset" ? undefined : poolEnv;
    env.DB_POOL_MAX = v;
    env.DB_CONNS_PER_INSTANCE = v;
  }
  const pool = resolvePoolSettings(env);
  const region = functionRegion();
  const results: PeakResult[] = [];
  for (let seed = 1; seed <= RUNS; seed++) {
    results.push(await simulatePeak({ seed, pool, functionRegion: region }));
  }
  const max = (f: (r: PeakResult) => number) => Math.max(...results.map(f));
  const worstErr = max((r) => r.errorPct);
  const worstP95 = max((r) => r.p95Ms);
  const leak = max((r) => r.oversold + r.soldOut);
  const demand = results[0].projectedDemand;
  const reservation = results.every((r) => r.reservationEnabled);
  const b = buildInfo();

  return (
    <main>
      <h1>Forecast 14:00 peak</h1>
      <p>
        {b.vercelEnv} build {b.commit}, function region {b.region}. Pool setting resolves to{" "}
        <b>{pool.max}</b> per instance (source: {pool.source}). {RUNS} simulated minutes of 1,500
        checkouts on 36 instances.
      </p>

      <form method="get" style={{ margin: "1rem 0" }}>
        <label>
          Pretend the pool variable is:{" "}
          <input name="poolEnv" defaultValue={poolEnv ?? ""} placeholder="50, abc or unset" />
        </label>{" "}
        <button type="submit">Run</button> <a href="/peak">reset</a>
        {pretending && <p><i>Pretending DB_POOL_MAX = {poolEnv}. This tests R7 only.</i></p>}
      </form>

      <table style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr>
            {["Run", "Errors %", "p95 ms", "Demand / budget", "DB accepted", "Refused", "Oversold", "Wrongly sold out"].map((h) => (
              <th key={h} style={cell}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {results.map((r, i) => (
            <tr key={i}>
              <td style={cell}>{i + 1}</td>
              <td style={cell}>{r.errorPct}</td>
              <td style={cell}>{r.p95Ms}</td>
              <td style={cell}>{r.projectedDemand} / {APP_BUDGET}</td>
              <td style={cell}>{r.peakOpen}</td>
              <td style={cell}>{r.refusals}</td>
              <td style={cell}>{r.oversold}</td>
              <td style={cell}>{r.soldOut}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Worst case over {RUNS} runs</h2>
      <table style={{ borderCollapse: "collapse" }}>
        <tbody>
          <tr><td style={cell}>R1 errors below {LIMITS.maxErrorPct}%</td><td style={cell}>{verdict(worstErr < LIMITS.maxErrorPct)} ({worstErr}%)</td></tr>
          <tr><td style={cell}>R2 demand at or below {APP_BUDGET}</td><td style={cell}>{verdict(demand <= APP_BUDGET)} ({demand})</td></tr>
          <tr><td style={cell}>R3 p95 below {LIMITS.maxP95Ms} ms</td><td style={cell}>{verdict(worstP95 < LIMITS.maxP95Ms)} ({worstP95} ms)</td></tr>
          <tr><td style={cell}>R4 reservation on, no stock leak</td><td style={cell}>{verdict(reservation && leak === 0)} (reservation {reservation ? "on" : "off"}, leak {leak})</td></tr>
        </tbody>
      </table>
      <p style={{ color: "#555" }}>
        R5 and R6 are properties of the Vercel project (Settings and Deployments), not of this build.
        R7: use the box above with 50, abc or unset and check that demand stays at or below {APP_BUDGET}.
      </p>
    </main>
  );
}
