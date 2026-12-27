---
status: accepted
scope: platform
summary: A named product takes in requests and breaks them into domains and capabilities, its one lane of agents delivers them, a service belongs to one domain, and each ticket and pull request declares one capability that enters the domain list when work starts.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0315: A product is long-lived and has one lane, and each ticket names one capability

Source: [`infra/plans/18-product-lanes.md` § The Model](../../infra/plans/18-product-lanes.md#the-model)

Refines: [Lanes are products built from capabilities](0190-lanes-are-products-built-from-capabilities.md)

## Context

[Lanes are products built from capabilities](0190-lanes-are-products-built-from-capabilities.md)
made a lane and a product the same thing. The owner's review of the
Undercurrent cockpit on 2026-12-19 showed three gaps. The cockpit cannot show
which domains a product uses. It cannot show which capabilities agents work on
now, or what each capability costs. A capability enters `CAPABILITIES.md` only
after it ships
([Each domain keeps its own charter, capabilities, glossary and ADRs](0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)),
so a ticket has no capability to name while the work is in flight.

## Decision

- **A product is long-lived and named**, such as Undercurrent or Flagger. It
  takes in feature requests, ideas and complaints from people and agents. It
  breaks each one it accepts down into the domains and capabilities where the
  work belongs. After the work is live, the product is the expert on how to
  use it. A product composes capabilities and owns none of them.
- **A product has exactly one lane.** The lane is the steady stream of agents
  that works for the product. It turns the breakdown into tickets, spawns the
  agents it needs and pushes the work through to live. Every agent belongs to
  one lane. This replaces the rule of the refined ADR that a lane is a product.
- **A capability belongs to one domain** and is a group of features. A service
  belongs to one domain and hosts its capabilities. The service names its
  domain itself, through the attachment of
  [A service attaches to each platform product from its app record, and Kore makes each attachment](../domains/kore-api/decisions/0313-a-service-attaches-to-each-platform-product-from-its-app-record-and-kore-makes-each-attachment.md).
- **Each ticket names one capability** on a body line
  `Capability: <domain>/<capability-slug>`. Integration work of a cross-domain
  product names `<product>/integration`. Developer tooling names a capability
  of the factory domain.
- **A capability enters its domain's `CAPABILITIES.md` when the first ticket
  names it**, with a slug and a state: decided, contract, built-dark, proven or
  live. This amends the rule of
  [Each domain keeps its own charter, capabilities, glossary and ADRs](0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
  that a capability enters only after it ships.
- **Each pull request declares the same `Capability:` line** in its
  declaration. The check refuses a missing line or an unknown slug. It does
  not compare the line with the changed files.
- **Charters, products and capabilities stay markdown in git.** Each product
  gets `docs/products/<slug>/PRODUCT.md`. Work order and plan work do not go
  into new plan files.

## Consequences

- The Undercurrent cockpit shows one card for each product, with its domains,
  its lane and the uptime of its services. Spend rolls up from agent to ticket
  to capability.
- Open `ready-for-agent` tickets get the `Capability:` line in a one-time
  backfill before the check is enforced.
- The products table of the context map is generated from the product files,
  so its parsers keep working.
- A capability in state decided is not shipped. Only the state live means that
  users can use it.
