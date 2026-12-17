---
status: proposed
scope: platform
summary: OpenFGA backs only the Backstage permission policy, is rebuilt from the Organization resources by one derived writer on CloudNativePG, fails closed, and waits behind per-tenant Keycloak.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0263: OpenFGA is a read model of the Organization tree and is Later

Source: [`infra/plans/19-capability-tiers.md` § Tier 10 queue](../../infra/plans/19-capability-tiers.md#tier-10-queue-suborg-sandbox-openfga-score-2)

## Context

Backstage needs a permission policy. The policy must show each organization admin only their own part of the organization tree. The [Organization API](../domains/suborgs/decisions/0038-organization-hierarchy-depth-and-labels.md) holds the desired state of the tree.

The [Derive identity from ServiceAccounts and layer authorization](../domains/identity/decisions/0007-workload-identity-and-layered-authorization.md) decision gives OPA the contextual Layer 7 decisions. It does not give OPA the Backstage permission questions. A relationship-based authorization store can answer those questions from tuples. OpenFGA is that store.

The [Spec: OpenFGA for Backstage permissions from derived Organization tuples, Later](https://github.com/corekraft/kore/issues/1130) issue names the work. This ADR is the first step of that work, from [Write the OpenFGA ADR](https://github.com/corekraft/kore/issues/1138). This ADR changes no code, no cluster and no flag.

## Decision

1. **OpenFGA backs the Backstage permission policy only.** It answers no other permission question. OPA keeps the contextual Layer 7 decisions.
2. **OPA does not query OpenFGA.** That alternative is not chosen. It adds a second failure point and latency to OPA's request path, and it gains nothing today.
3. **The Organization API stays the one desired-state owner of the tree.** OpenFGA holds a read model only. The Organization resources are the source, and the read model is rebuilt from them.
4. **One derived writer is the only writer of tuples.** Nobody writes a tuple by hand, and Backstage never writes one. This ADR rejects a custom controller. Kore never reimplements reconciliation.
5. **OpenFGA stores its data in PostgreSQL through CloudNativePG,** as [Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](../domains/data-services/decisions/0049-data-store-implementations.md) describes. The memory and sqlite engines lose their state, so the service does not use them.
6. **A permissions outage fails closed.** When OpenFGA cannot answer, Backstage denies the request.
7. **The service sits behind the flag `openfga-service`, which is off in every environment.** Its safety pattern is feature-flagged. The flag enters the flag catalog with [Add the OpenFGA service and its CloudNativePG database behind a flag, off](https://github.com/corekraft/kore/issues/1141).
8. **OpenFGA is Later.** It waits behind per-tenant Keycloak, as [Give each tenant its own Keycloak with groups mirroring organizations](../domains/identity/decisions/0040-keycloak-human-identity.md) describes. Per-tenant Keycloak is a prerequisite for the whole spec, not for this ADR.

### Checks left open

This ADR does not decide these checks. It names them for the build issues.

- **CloudNativePG in the local environment.** Nobody has checked whether it runs there. No cluster command ran for this ADR.
- **The Backstage OpenFGA policy plugin.** Nobody found one. So Kore writes the policy itself, in [Back the Backstage permission policy with OpenFGA](https://github.com/corekraft/kore/issues/1142).

## Consequences

- Each permission question has one owner. OPA owns the contextual Layer 7 decisions, and OpenFGA owns the Backstage permission policy.
- The Organization resources are the only input to the tuples. A tuple that disagrees with them is wrong, and the writer rebuilds it.
- A lost OpenFGA store is rebuilt from the Organization resources, because the read model holds no fact of its own.
- Backstage cannot show a permission while OpenFGA is down. Users see a denial, not a partial tree. This follows from the fail-closed rule.
- The build runs in five issues, in this order:
  1. [Pin OpenFGA and run its model test in CI](https://github.com/corekraft/kore/issues/1139).
  2. [Write OpenFGA tuples from the Organization resources with one derived writer](https://github.com/corekraft/kore/issues/1140).
  3. [Add the OpenFGA service and its CloudNativePG database behind a flag, off](https://github.com/corekraft/kore/issues/1141).
  4. [Back the Backstage permission policy with OpenFGA](https://github.com/corekraft/kore/issues/1142).
  5. [Prove an organization admin sees only their own tree, live, once](https://github.com/corekraft/kore/issues/1143).
- The live proof in the last issue waits for per-tenant Keycloak.
