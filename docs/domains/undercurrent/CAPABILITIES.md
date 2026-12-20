---
status: active
summary: The capabilities Undercurrent offers. A capability enters at state decided when the first ticket names it. The bullets under Not yet a capability are not entries yet.
last-verified: 2026-12-18
capabilities:
  [
    {
      id: product-card,
      title: "Undercurrent shows one card for each product, with its domains, its lane and the uptime of its services",
      status: decided,
      flag: none,
      flag-reason: "The flag undercurrent.cockpit-product-card is not declared yet. The ticket on the product card declares it.",
      products: [undercurrent],
      items: [],
      decided-by: [315],
      environments: {},
    },
  ]
---

# Undercurrent capabilities

A capability enters this file at state decided when the first ticket names it, as [A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md) decides. The entries are in the front matter.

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
