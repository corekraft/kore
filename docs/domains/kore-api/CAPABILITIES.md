---
status: active
summary: The capabilities the Kore API offers, each with its state written by harness capability status from its evidence.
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
    {
      id: tenant-state-in-postgresql,
      title: "Tenant state is kept as data in PostgreSQL and not in the Kore repository",
      status: decided,
      flag: none,
      flag-reason: "The bullet names no flag.",
      products: [kore-api],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: signed-release-per-app-version,
      title: "Each app version has one signed release, and each environment adds only its values",
      status: decided,
      flag: none,
      flag-reason: "The bullet names no flag.",
      products: [kore-api],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: namespace-per-service,
      title: "Each service gets its own namespace",
      status: decided,
      flag: none,
      flag-reason: "The bullet names no flag.",
      products: [kore-api],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: single-writer-of-tenant-objects,
      title: "The Kore API is the only writer of tenant objects",
      status: decided,
      flag: none,
      flag-reason: "The bullet names no flag.",
      products: [kore-api],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: resource-and-task-layers,
      title: "The API has a resource layer and a task layer generated from one operation catalog",
      status: decided,
      flag: none,
      flag-reason: "The bullet names no flag.",
      products: [kore-api],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: caller-authentication,
      title: "Each kind of caller has its own authentication: Keycloak for a person, an OpenBao token for a system and a GitHub OIDC token for a pipeline",
      status: decided,
      flag: none,
      flag-reason: "The bullet names no flag.",
      products: [kore-api],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: nonprod-first,
      title: "A change goes to kore-nonprod first, and the prod digest moves only after nonprod is healthy",
      status: decided,
      flag: none,
      flag-reason: "The bullet names no flag.",
      products: [kore-api],
      items: [],
      decided-by: [],
      environments: {},
    },
  ]
---

# Kore API capabilities

A capability enters this file at state decided when the first ticket names it, as [A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md) says.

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

## tenant-state-in-postgresql

The decision record [The Kore API keeps tenant state in PostgreSQL](decisions/0271-the-kore-api-keeps-tenant-state-in-postgresql.md) also changes the rule in [AGENTS.md](../../../AGENTS.md) on desired state.

## namespace-per-service

The decision record [Each service gets its own namespace, named by service, suborg and environment](decisions/0273-each-service-gets-its-own-namespace-named-by-service-suborg-and-environment.md) refines an older decision record, [Scope the Organization and Service platform APIs to the cluster](../suborgs/decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md).
