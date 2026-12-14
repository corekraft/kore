---
status: active
summary: The capabilities Database change safety offers, each with its status written by harness capability status from its evidence; the six that "App migrations run before the rollout, expand first and contract after the soak" decides are accepted with it (#2505, 2026-12-02), and the status command writes each rung.
last-verified: 2026-12-02
capabilities:
  [
    {
      id: migration-before-rollout,
      title: "An application's migrations run as a Sync-phase hook before the rollout, so a failed migration keeps the old pods serving",
      status: decided,
      flag: app-delivery,
      products: [database-change, golden-path, ship-an-app],
      items: [1570, 2505],
      decided-by: [171],
      environments: {},
    },
    {
      id: database-role-split,
      title: "A migration credential with DDL rights and a runtime credential with DML rights only, each generated and rotated by External Secrets",
      status: decided,
      flag: database-role-split,
      products: [database-change, data-services, suborg-sandbox],
      items: [1584, 1598, 1603, 2505],
      decided-by: [171],
      environments: {},
    },
    {
      id: expand-only-releases,
      title: "A normal release carries only expand migrations, checked by a fail-closed DDL allowlist and an N-1 test against the previous release",
      status: decided,
      flag: app-delivery,
      products: [database-change, images, ship-an-app],
      items: [1564, 2505],
      decided-by: [171],
      environments: {},
    },
    {
      id: contract-release,
      title: "A contract release ships alone, after its soak window and against a restorable backup, as a data contract or a code contract",
      status: decided,
      flag: app-delivery,
      products: [database-change, app-release, data-protection, ship-an-app],
      items: [1535, 1564, 1579, 1652, 1658, 2505],
      decided-by: [171, 155],
      environments: {},
    },
    {
      id: shadow-migration,
      title: "The release's migrations run first on a copy of the data cloned from the live primary, and the release stops unless the previous and new suites still pass",
      status: decided,
      flag: app-delivery,
      products: [database-change, golden-path, data-protection, ship-an-app],
      items: [1586, 2506, 1657, 2505],
      decided-by: [171, 155],
      environments: {},
    },
    {
      id: break-glass,
      title: "A recorded, owner-visible emergency skip of the shadow run that bypasses nothing else",
      status: decided,
      flag: app-delivery,
      products: [database-change, ship-an-app],
      items: [1587, 2505],
      decided-by: [171],
      environments: {},
    },
  ]
---

# Database change safety capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

The six below are decided by
[App migrations run before the rollout, expand first and contract after the soak](decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md),
accepted on #2505 on 2026-12-02. `contract-release` and `shadow-migration`
also rest on
[Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)
for the restorable backup and the scratch clone that they name. The built work
carries no `shape:impl` label, so the status command counts it toward no rung
yet ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), Refinements of 2026-11-29); each entry reads `decided` until a
`shape:impl` item merges.

- **`migration-before-rollout`**: #1570 (built).
- **`database-role-split`**: #1584 and #1598 (built); #1603 is its live proof,
  which is still open.
- **`expand-only-releases`**: #1564 (built).
- **`contract-release`**: #1535 and #1564 (built); #1579 is the gate, and the
  restorable rule (#1652) and the backup before a migration (#1658) are
  Data protection's.
- **`shadow-migration`**: #1586 and #2506, with the scratch clone (#1657) that
  Data protection builds.
- **`break-glass`**: #1587.
