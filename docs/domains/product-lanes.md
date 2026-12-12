# Product lanes

The [context map](context-map.md) links to this file.

**Capability**:
One thing the platform offers, said in user terms, such as "an operator
restores a database into a scratch copy". It climbs from decided to contract,
built behind a flag, proven and live.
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

**Domain product**:
The lane that builds one domain. It is the domain, with its own backlog,
researcher, challenger, judge and workers.
_Avoid_: Topic lane, team

**Cross-domain product**:
A lane that owns a result needing several domains. It owns only the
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
