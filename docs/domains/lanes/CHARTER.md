---
status: active
summary: Lanes structures the work of each product so it reaches live. It holds the owner's weights, each product's queue, the request states and the claims, moves work by events and declared rules, and serves all of it through one API and an MCP server. Wayfinder, its trusted graph of accepted work, is part of it.
last-verified: 2027-01-02
owns: ["docs/domains/lanes/**", "apps/lanes/**", "tools/kore/integration/contracts/lanes/**"]
---

# Lanes

Lanes is the domain that structures the work of each product so that it
reaches live. It gives each product a share of the agents, keeps the order of
each product's work and moves each request from received to live. It uses
feature flags, the agent runtime and other platform products to do this. The
Lanes product owns this domain.

The decision is
[A product envoy and a lane lead run each product, the owner sets weights, and Lanes moves work by events](../../decisions/0318-a-product-envoy-and-a-lane-lead-run-each-product-the-owner-sets-weights-and-lanes-moves-work-by-events.md).
It refines
[A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md).

[Wayfinder orders the accepted work, and the merge of each turn starts the next](../../decisions/0516-wayfinder-orders-the-accepted-work-and-the-merge-of-each-turn-starts-the-next.md)
refines both for the work order, the lanes of a product and the start of work.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then the
[product lanes terms](../product-lanes.md), then this charter, then this
domain's [glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **Wayfinder.** The trusted graph of accepted work: goals, leaves, blocked-by
  edges and their order. GitHub Issues are its intake and its public record.
- **The relay.** After its merge, the agent of one turn finishes
  it, and that starts the next turn with its packet. No
  agent leads the work.
- **Claims.** A claim holds one leaf ticket for one agent sandbox. Wayfinder
  keeps the claim and shows it on the issue.
- **Weights and queues.** The owner sets the weight of each product. Each
  product ranks its goals, and Wayfinder calculates the order below them. Lanes gives a free slot to
  the product that is furthest below its share.
- **Requests and their states.** A request moves through received, grilling,
  specced, delivering and live, or ends as closed with a reason.
- **Rules on events.** Each mechanical move is a rule declared in git that
  fires on one event. Each firing writes one line on the request's timeline.
- **Idea-to-live and spend.** Lanes records both numbers for each request and
  rolls them up to the product.
- **The owner digest.** One daily comment on one pinned issue lists the
  approved request briefs. The owner replies to veto or steer.
- **One API and an MCP server.** Every view, every agent and the owner use
  the same API.
- **The lanes view.** Each product is one line with the five states as
  stations and each request as a dot.

## What it does not offer

- **A runner.** Lanes asks the agent runtime for each agent sandbox. Until the
  agent runtime can start one, lane leads start agents with hc.
- **A merge.** The judge merges.
- **Charters, products and capabilities.** They stay markdown in git.
- **A tenant product.** Lanes serves only the `factory` suborg for now.

## Next to other domains

- **Factory** keeps the role definitions in `.claude/agents/`, the judge and
  `tools/harness/src/lanes/**`. Lanes replaces that harness code later.
- **Agent runtime** starts and lists the agent sandboxes that Lanes asks for.
- **Undercurrent** reads the lane subject that Lanes pushes.
- **App flags** keeps the flags that Lanes changes behind.
- **Identity** owns the grants of the lane leads, the envoys and the API
  callers.

## Invariants

- **One leaf, one claim.** A leaf has at most one claim.
- **One domain, one owning product.** Only the owning product's lane changes
  a domain's code.
- **A rerank never stops a running claim.** It changes only the next claim.
- **Every change to a weight or an order has an audit entry.**
- **Every mechanical move has a rule and an event.**
