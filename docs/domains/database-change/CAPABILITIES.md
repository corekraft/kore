---
status: active
summary: The capabilities Database change safety offers, each with its status written by harness capability status from its evidence; none is listed yet, because ADR 0171, which decides them all, is still proposed.
last-verified: 2026-11-29
capabilities: []
---

# Database change safety capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

The list is empty. A capability enters it only once it is decided, by an
accepted ADR in `decided-by` or a closed `shape:decision` item among its items.
Every capability below rests on
[ADR 0171](../../decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md),
which is `proposed`, so the status command refuses each one. #2505 asks for the
decision; once it closes, each entry is added with `decided-by: [171]` and #2505
among its items, and the status command writes its rung.

## Not yet a capability

Each with the record it takes once decided. The built work (#1535, #1564,
#1570, #1584, #1598) carries no `shape:impl` label, and the status command
counts only `shape:impl` items toward `built` (ADR 0193, Refinements of
2026-11-29).

- **`migration-before-rollout`**, migrations run before the rollout. Flag
  `app-delivery`. Products: database-change, golden-path, ship-an-app. Items:
  #1570 (built), #2505.
- **`database-role-split`**, a migration credential and a runtime credential.
  Flag `database-role-split`. Products: database-change, data-services,
  suborg-sandbox. Items: #1584 and #1598 (built), #1603 (its live proof), #2505.
- **`expand-only-releases`**, normal releases carry only expand migrations,
  checked by a fail-closed allowlist and the N-1 check. Flag `app-delivery`.
  Products: database-change, images, ship-an-app. Items: #1564 (built), #2505.
- **`contract-release`**, a contract release ships alone, after its soak and
  against a restorable backup. Flag `app-delivery`. Products: database-change,
  app-release, data-protection, ship-an-app. Items: #1535 and #1564 (built),
  #1579, #1652 (the restorable rule, a request to Data protection), #1658 (the
  backup before a migration, a request to Data protection), #2505.
- **`shadow-migration`**, a shadow run on a copy of the data before the real
  migration. Flag `app-delivery`. Products: database-change, golden-path,
  data-protection, ship-an-app. Items: #1586, #2506, #1657 (the scratch copy, a
  request to Data protection), #2505.
- **`break-glass`**, a recorded, owner-visible skip of the shadow run. Flag
  `app-delivery`. Products: database-change, ship-an-app. Items: #1587, #2505.
