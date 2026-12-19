---
status: active
summary: The capabilities the Kore API offers, each decided by an accepted ADR, with its flag or the reason it has none, the products it serves and its items. A service names its domain in its app record, and Kore refuses a domain that is not a slug.
last-verified: 2026-12-19
capabilities:
  [
    {
      id: service-domain,
      title: "A service names its domain in its app record, and Kore refuses a domain that is not a slug",
      status: decided,
      flag: none,
      flag-reason: "spec.domain is an optional property that no record carries yet, so no running service changes; the slug check applies only to a record that sets it",
      products: [kore-api],
      items: [],
      decided-by: [315],
      environments: {},
    },
  ]
---

# Kore API capabilities

A capability enters this file once an accepted ADR decides it, with its
`decided-by`, its flag and its items, as
[Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
requires. Each entry below is written in that layout.

## service-domain

A service names its one domain in `spec.domain` of its app record, a slug such
as `undercurrent`, and Kore refuses a value that is not a slug.

- **Decided by**
  [A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md#decision)
  (accepted).
- **Flag:** none. `spec.domain` is optional, so a record without it renders and
  validates as before.
- **Products:** Kore API.
- **Items:** none filed.
- **Environments:** none.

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
