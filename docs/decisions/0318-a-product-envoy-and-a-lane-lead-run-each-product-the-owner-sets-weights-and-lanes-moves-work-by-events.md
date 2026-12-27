---
status: accepted
scope: platform
summary: Each product has a product envoy that acts for the owner and a lane lead that unblocks its lane. The owner sets a weight for each product, each product ranks its own queue, request briefs are approved automatically with a daily owner digest, and the Lanes service moves work by events and declared rules.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0318: A product envoy and a lane lead run each product, the owner sets weights, and Lanes moves work by events

Source: [Lanes charter](../domains/lanes/CHARTER.md#what-it-offers)

Refines: [A product is long-lived and has one lane, and each ticket names one capability](0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md),
[Lanes are products built from capabilities](0190-lanes-are-products-built-from-capabilities.md)

## Context

[A product is long-lived and has one lane, and each ticket names one capability](0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md)
says what a product and a lane are. It does not say who acts for the
product, who ranks work, or how work moves. Today one owner-relay session
coordinates every lane, and owner-main decides for the owner. The owner ranks
products and capabilities under
[Lanes are products built from capabilities](0190-lanes-are-products-built-from-capabilities.md).
The owner tried an orchestrator tick and did not like it. The owner grilled
these points on 2026-12-19.

## Decision

- **A new lanes domain owns the Lanes service and Wayfinder.** It splits from
  the factory domain. The Lanes product owns the lanes domain. The Harness
  product owns the factory domain. Wayfinder is the capability
  `lanes/wayfinder`.
- **One domain has one owning product.** Only that product's lane changes the
  domain's code. A consumer sets the shape it needs in its own repository,
  such as a row in its own `flags.yaml`. A consumer that needs a new feature
  sends a request to the owning product.
- **Each product has a product envoy.** The envoy acts for the owner. It takes
  in requests, does the research, grills alone first, and writes a request
  brief. It decides where the work fits and ranks its product's queue. It asks
  the owner only about money. Until each product has its own envoy,
  owner-main is the envoy of every product.
- **Each lane has a lane lead.** The lane lead is the inbox for what the
  agents cannot do. It decides, sends back, slices again and unblocks. It asks
  its envoy for decisions. It talks to another lane only through a request.
  The owner-relay role becomes the lane-lead role, with one instance for each
  lane.
- **The lane slices for Haiku.** The lane runs to-spec and to-tickets on the
  request brief. Each leaf ticket fits one Haiku writer at effort high. Each
  leaf obeys the writing-for-agents and ASD-STE100 skills. Ticket review gates
  each leaf.
- **Request briefs are approved automatically.** The owner gets one daily
  comment on one pinned "Owner digest" issue. The owner replies `veto` or
  `steer` with a note. A veto closes the request, closes its open pull
  requests and keeps merged work dark. A steer pauses new claims until the
  envoy revises the brief. The digest replaces the owner inbox.
- **A request has five states and one end state.** The states are received,
  grilling, specced, delivering and live. A request can also end as closed,
  with one reason: duplicate, does not fit, vetoed or superseded. Live means
  the last leaf, the live proof, closed.
- **Each request records two numbers.** Idea-to-live is the time from received
  to live, split by state. Spend is the cost of every agent sandbox on its
  leaves plus the grilling. Both roll up to the product.
- **The owner sets weights, and each product ranks its own queue.** A weight
  is a product's share of worker agent sandboxes. When a slot is free, Lanes
  gives it to the product that is furthest below its share. That product's
  top unblocked leaf gets the slot. Envoys and lane leads do not count
  against the share. A rerank changes only the next claim. A running claim
  finishes its slice. This replaces the rule of
  [Lanes are products built from capabilities](0190-lanes-are-products-built-from-capabilities.md)
  that the owner ranks products and capabilities.
- **Stop-the-line work skips the weights.** An outage goes to the product
  that owns the service's domain. A red main goes to the Harness product.
  Each takes the next free slot.
- **Lanes moves work by events and declared rules.** Each request and each
  leaf is a state machine. It moves only on an event, such as CI finished,
  pull request merged, agent sandbox gone or claim given back. Each mechanical
  move is a rule declared in git. Each rule that fires writes one line on the
  request's timeline. A state older than the product's normal age wakes the
  lane lead. The judge stays the only role that merges.
- **A claim is a Wayfinder feature.** A claim holds one leaf for one agent
  sandbox. A leaf has at most one claim. Wayfinder mirrors the claim on the
  issue. A claim ends on merge, on give-back or when the agent sandbox is
  gone.
- **Work order is Lanes data.** Weights, queue order, claims and request
  states are records of the Lanes service, with an audit entry for each
  change. One HTTP API and an MCP server over it serve every view. The owner
  steers through a Claude session or the MCP server.
- **Lanes reports through Undercurrent.** Lanes pushes the lane subject.
  The agent runtime pushes the agent subjects. Undercurrent shows each product
  as one line, with the five states as stations and each request as a dot.
- **A mandate is a product's current goal.** A Horizon tier is a rank hint,
  not a lane.
- **Lanes serves only the factory suborg for now.**

## Consequences

- The lanes of 2026-12-18 map to products: Undercurrent to undercurrent,
  flags to Flagger, attachments to a goal of kore-api and identities to
  identity. The Horizon Now lane ends. Its tickets go to the product that owns
  their capability.
- The bd work graph and its claims in `~/lanes/beads` retire when the
  Wayfinder claims API is live. `tools/harness/src/lanes/**` stays with the
  factory domain until the Lanes service replaces it.
- Lanes is built in five stages: this domain, the Wayfinder claims API, the
  weights and queue API with its MCP server, the envoy and lane-lead roles on
  Undercurrent first, then agent sandboxes from the agent runtime in place of
  hc.
- The lane view of Undercurrent moves to Lanes at `/lanes/<product>`. The
  product card keeps summary numbers and a link.
