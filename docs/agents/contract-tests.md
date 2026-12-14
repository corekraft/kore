# Contract tests between products

When one product asks another for a capability, the request carries a contract
test at the boundary. This page states how that test is written, owned, run and
closed. The decision is [Work is shaped as decision, contract, flagged implementation, live proof and activation](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md);
the graph decisions in
the [Product Lanes Plan](../../infra/plans/18-product-lanes.md#graph-and-running-decisions-2026-11-28-grilling)
record the reasons. A **contract test** is defined in the
[context map](../domains/context-map.md#work-graph).

## The convention

- **The requester writes the test and owns it.** The product that asks for the
  capability is the requester. The provider, the product that supplies it, does
  not write the test.
- **TypeScript surfaces** put the test in the integration tier, under the
  requester's folder: `tools/<pkg>/integration/contracts/<requester>/`.
- **Chart and manifest surfaces** use a **render-only, byte-identical** test:
  it renders the surface and compares the output with the expected bytes.
- **The provider runs the test locally as evidence and never edits it.** The
  provider does not change the test to make it pass.
- **It is not a CI gate.** CI does not block a merge on the contract test.
- **The request closes only once the test passes in the provider.**

## Owned paths

`tools/<pkg>/integration/contracts/<requester>/` belongs to the requester. The
owned-paths rule, which enforces that ownership and says how a domain's charter
lists its own folder, is the domains topic's work
([Product Map and Domain Charters, in the Product Lanes Plan](../../infra/plans/18-product-lanes.md#step-4-product-map-and-domain-charters),
[Each domain keeps its own charter, capabilities, glossary and ADRs](../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).
This page states the convention and does not add that check. The
[context map](../domains/context-map.md) names each product's contract tests
as its own.

## Where the convention applies

| Surface           | Test                                         | Owned by  | Run by            |
| ----------------- | -------------------------------------------- | --------- | ----------------- |
| TypeScript        | Integration test in `contracts/<requester>/` | Requester | Provider, locally |
| Chart or manifest | Render-only, byte-identical test             | Requester | Provider, locally |

The plan and the ADR name the folder for TypeScript surfaces. For a chart or
manifest surface they name only the kind of test, so its file path is not fixed
here.
