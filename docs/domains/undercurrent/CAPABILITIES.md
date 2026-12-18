---
status: active
summary: The capabilities Undercurrent offers. None is listed yet, because the platform-service steps are still to be built; each enters once it ships behind its flag.
last-verified: 2026-12-18
capabilities: []
---

# Undercurrent capabilities

A capability enters this file once an accepted ADR decides it and it ships,
with its `decided-by`, its flag and its items, as
[Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
requires. Until then the list is empty.

## Not yet a capability

Each entry is decided by [Undercurrent is a platform service that keeps the records of every subject Kore runs](../../decisions/0306-undercurrent-is-a-platform-service-that-keeps-the-records-of-every-subject-kore-runs.md) and waits for its step
in [Undercurrent Cockpit Plan](../../../infra/plans/24-undercurrent-cockpit.md).

- **The cockpit**: the verdict, the look-first list and one card for each
  registered service ([Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md)).
- **A platform service in every environment**, with the prod instance as the
  single view of the factory (Step 12).
- **An outside prober** that reports when Undercurrent is unreachable (Step 13).
- **Registration by the owner of each subject**, through one registration API
  (Step 14).
- **Agent registration and agent state from OpenTelemetry** (Step 15).
- **The factory band and the agent statistics** (Step 16).
- **Spend with its projection and its detail by capability** (Step 17).
