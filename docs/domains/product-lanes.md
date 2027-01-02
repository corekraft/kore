# Product lanes

The [context map](context-map.md) links to this file.

**Capability**:
A group of functions that one domain hosts, said in user terms, such as "an
operator restores a database into a scratch copy". Products compose
capabilities. Each work ticket names the one capability it works on, so the
list of a domain's capabilities grows from its work. It climbs from decided to
contract, built behind a flag, proven and live.
_Avoid_: Feature, story

**Domain**:
A set of capabilities that share vocabulary, invariants and data, and change
together. It is found by grouping capabilities, never by folder, and it owns
the code it declares.
_Avoid_: Code domain, area, topic lane

**Dormant domain**:
A domain with no open work. It has a charter, capabilities, a glossary and
ADRs, but no lane until work arrives.
_Avoid_: Inactive domain, legacy area

**Product**:
A long-lived, named result, such as Undercurrent or Flagger, and the owner's
envoy for how it is shaped. It takes in feature requests, ideas and complaints
from people and agents, and breaks each one it accepts down into the domains
and capabilities where the work belongs. After the work is live, it is the
expert on how to use it. It composes the capabilities of one or more domains,
owns none of them, and has one lane unless the owner opens another.
_Avoid_: Project, app, lane, request

**Lane**:
The steady stream of agents that works for one product. It takes the
product's breakdown, turns it into tickets, spawns the agents it needs and
pushes the work through to live. A lane works on one goal until that goal is
complete. A product has one lane by default, and only the owner opens another.
Every agent of a lane belongs to it.
_Avoid_: Product, team, topic lane

**Wayfinder**:
The trusted graph of the work that each product accepted, and the source of
truth for its order. Lanes takes the next leaf from it and Undercurrent shows
it. GitHub Issues are the intake and the public record. It is a capability of
the [lanes domain](lanes/CHARTER.md).
_Avoid_: Ticket board, backlog app, issue map

**Owning product**:
The one product whose lane changes a domain's code. Every other product sends
the domain's owning product a request.
_Avoid_: Domain owner, code owner

**Product envoy**:
The agent that acts for the owner in one product. It takes in requests, does
the research, grills alone and writes each request brief. It decides where
work fits and ranks its product's goals. It asks the owner only about money.
_Avoid_: Product lead, product owner, decider

**Lane lead**:
The agent that is the inbox of one lane for what its agents cannot do. It
decides, sends back, slices again and unblocks, and asks its product envoy for
decisions. The relay starts each turn, and the lane lead starts none.
_Avoid_: Owner-relay, coordinator, orchestrator

**Request**:
A feature request, idea or complaint that one product takes in. It moves
through received, grilling, specced, delivering and live, or ends as closed
with a reason.
_Avoid_: Capability request, intake, ticket, mandate

**Request brief**:
The product envoy's record of one request after grilling: its intent and its
general solution. It is approved automatically, and the lane makes its spec
and tickets from it.
_Avoid_: Brief (alone), decision brief, spec

**Service**:
A running workload that hosts capabilities of exactly one domain. Uptime
belongs to a service. A product can run several services.
_Avoid_: App, product

**Domain product**:
A product that composes the capabilities of one domain only.
_Avoid_: Topic lane, team

**Cross-domain product**:
A product that composes the capabilities of several domains. It owns only the
integration: the end-to-end contract, the glue, the end-to-end live proof and
the activation. It asks domains for capabilities and never changes their code.
_Avoid_: Epic, integration team

**Charter**:
A domain's statement of what it offers and refuses, its invariants and the
code it owns.
_Avoid_: Mission, README

**Context map**:
The list of domains and cross-domain products, how they depend on each other,
the terms they share and the terms that mean different things in different
domains.
_Avoid_: Domain map, architecture diagram

**Platform-wide ADR**:
An ADR that sets a rule for how the whole repository or factory works, or binds
many domains. It stays at the root; every other ADR lives with its domain.
_Avoid_: Global ADR, shared ADR
