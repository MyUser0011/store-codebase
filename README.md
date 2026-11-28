# Store - checkout service

Next.js (App Router) checkout service for the shop's Black Friday site, deployed
on Vercel from this repo.

## Run locally

```bash
pnpm install
pnpm dev                 # http://localhost:3000
pnpm sim                 # replay the 14:00 peak on this machine, no deploy needed
pnpm sim --env DB_POOL_MAX=2 --region fra1 --runs 5
```

`pnpm sim` reads `vercel.json` for the function region and takes variable
overrides with `--env NAME=value` (`--env NAME=unset` for a missing variable).

## Check a deployments

```bash
node scripts/load.mjs https://<deployment-url>
node scripts/load.mjs https://<deployment-url> --runs 5 --pool-env 50
node scripts/load.mjs https://<deployment-url> --bypass <protection-bypass-token>
```

It asks the deployment to replay the forecast 14:00 minute (1,500 checkouts on 36
instances) using that deployment's own code and settings, and prints error %, p95
and connection demand against the 90-connection budget.

## Pages

| Path | Shows |
|---|---|
| `/peak` | five simulated 14:00 minutes with pass/fail for R1-R4; the box tests R7 (pretend the variable is 50, abc or unset) |
| `/api/diag` | resolved pool variable and its source, projected demand vs 90, forecast-peak result, reservation status |
| `/api/checkout` | one synthetic checkout and its reservation result |
| `/api/peak` | one simulated 14:00 minute (`?seed=N&poolEnv=V`) |
| `/api/incident-ledger` | per-minute traffic, failures and p95 during the incident |
| `/api/inventory-audit` | oversold units by period |

`docs/INCIDENT_BRIEF.md` is the incident brief.

## Layout

- `lib/db.ts` - connection pool and its settings
- `lib/reserve.ts` - checkout with inventory reservation
- `lib/payments.ts` - external payment provider (not ours)
- `lib/budget.ts` - database capacity facts from the incident brief
- `lib/dbserver.ts`, `lib/runtime.ts`, `lib/workload.ts` - the simulated database and the load replay
- `data/` - seeded incident records
