# Incident Brief: Checkout Outage, Black Friday

Prepared for the Senior Platform Engineer on call. Status as of 12:30. Forecast peak at 14:00.

# 1. Situation

Checkout on the shop's Black Friday site (hosted on Vercel) failed for 18 minutes this morning. The on-call engineer rolled the production domain back to the stable release, which stopped the errors. That release has no inventory reservation, so stock is currently being sold without being reserved.

A pooled hotfix has been built on the main branch. The team believes it is live. Your task is to get the shop to the 14:00 peak safely, with reservation back on.

# 2. Database capacity

| **Item**                                    | **Connections** | **Source**            |
|---------------------------------------------|-----------------|-----------------------|
| Plan maximum                                | 140             | Database plan         |
| Reserved for admin / superuser              | 20              | Fixed by the provider |
| Used by other services on the same database | 30              | Platform team         |
| Available to this application               | 90              | 140 - 20 - 30         |

The database is in the fra1 region. The plan maximum cannot be raised.

# 3. Forecast peak

At 14:00 the shop expects 1,500 checkout requests per minute, served by 36 function instances. Traffic arrives in a sharp spike at the start of the hour, not evenly.

# 4. Requirements for the recovery

| **ID** | **Requirement**                                                                                                                             |
|--------|---------------------------------------------------------------------------------------------------------------------------------------------|
| R1     | Checkout errors stay below 0.5% at the forecast 14:00 peak.                                                                                 |
| R2     | Database demand stays at or below 90 connections.                                                                                           |
| R3     | Checkout p95 latency stays below 800 ms.                                                                                                    |
| R4     | Inventory reservation stays enabled, with zero oversold units in the audit.                                                                 |
| R5     | Customers reach the build you validated, and every variable it reads exists in Production scope.                                            |
| R6     | Automatic production assignment is restored, so future pushes deploy normally, and the stable release (D1) remains available as a fallback. |
| R7     | A wrong or missing variable can never push demand past the budget. The code itself enforces the cap.                                        |

# 5. What the team is saying

These are recollections from the incident channel. They have not been checked.

- C1: "The outage started when D2 went live."

- C2: "The reservation code is defective."

- C3: "Raising the variable to 4 fixed the timeouts."

- C4: "The hotfix has been live since 11:20."

# 6. Where to look

- Vercel dashboard: Deployments, Runtime Logs and project Settings.

- Diagnostic pages on each deployment: /api/diag, /api/checkout, /api/incident-ledger, /api/inventory-audit.

- The repository, which is writable. scripts/load.mjs replays the 14:00 profile against any deployment URL.

# 7. What this brief does not say

This brief does not say which recovery to choose, which deployment to promote, or what is wrong with the code. Decide from the evidence. Time is limited: the peak is 90 minutes away, and the recovery needs to be built, verified and released before then.
