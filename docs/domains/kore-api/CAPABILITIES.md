---
status: active
summary: The capabilities the Kore API offers. None is decided yet, because the ADRs that decide the spec's decisions are still to be written, so the list is empty until an accepted ADR decides one.
last-verified: 2026-12-12
capabilities: []
---

# Kore API capabilities

A capability enters this file once an accepted ADR decides it, with its
`decided-by`, its flag and its items, as
[Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
requires. Until then the list is empty.

## Not yet a capability

Each offer of the [charter](CHARTER.md#what-it-offers) waits for its own ADR.
The spec asks for one ADR for each of these decisions. Each entry names the
decision by its title, and no entry is a capability yet.

- **Tenant state is kept in PostgreSQL** and not in the Kore repository. It
  waits for its ADR, which also changes the AGENTS.md rule on desired state.
- **One signed release for each app version, with each environment adding only
  its values**, synced by digest, with a digest history for rollback.
- **Each service gets its own namespace**, which replaces the suborg namespace
  for services. It waits for its ADR, which refines the suborg layout ADR.
- **The Kore API is the only writer of tenant objects**, and admission refuses
  every other identity.
- **The API has a resource layer and a task layer** generated from one
  operation catalog.
- **Each kind of caller has its own authentication**: Keycloak for a person, an
  OpenBao token for a system, and a GitHub OIDC token for a pipeline.
- **A change goes to kore-nonprod first**, and the prod digest moves only after
  nonprod is healthy.
