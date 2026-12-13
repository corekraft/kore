---
status: proposed
summary: Each service gets its own namespace, named for its service, suborg and environment, and holds the namespaced objects of that service, while Organization stays cluster-scoped.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0272: Each service gets its own namespace, named by service, suborg and environment

Source: [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190)

Refines: [Scope the Organization and Service platform APIs to the cluster](../../suborgs/decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md), and replaces [A suborg is the namespace, quota and trust boundary of its services](../../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md)

## Context

Kubernetes RBAC grants access per namespace. The suborg ADR puts every service of a suborg in one namespace. Under it, each team in a suborg can read the pods, logs, Secrets and databases of the other team.

The cluster scope ADR made Organization and Service cluster-scoped, so that a Service could create its namespace. The namespaced objects of a service do not need that scope.

## Decision

1. Each service gets its own namespace. The name is `<service>-<suborg>-<environment>`, in the same order as the service's hostname, for example `undercurrent-platform-nonprod`.
2. The namespace carries the labels tenant, organization, product and team. The labels give the ancestry. No tool reads the ancestry from the name.
3. The CRDs make five kinds namespaced: Service, the database claim, the hostname claim, the grant and the secret reference. Each of them lives in the namespace of its service. Organization stays cluster-scoped.
4. The Kore API refuses a service name that another service already has. Two pairs of names can give the same namespace name. The Kore API also refuses a name that makes the namespace longer than 63 characters.
5. Undercurrent stays on its suborg namespace until its suborg moves to the Kore API.

## Consequences

- Access by product and team becomes a RoleBinding on one service namespace. Teams in one suborg stop reading each other's pods, logs, Secrets and databases.
- Until every suborg moves, two namespace shapes exist: the suborg namespace of Undercurrent and the service namespaces of the moved suborgs.
- The replaced ADR and the refined ADR stay in their current status until the suborgs lane marks them. This ADR edits neither.

## Migration

The move runs one suborg at a time, behind a flag. The git records continue behind the flag until a suborg moves. The rule is in [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190).

This ADR does not design the move. The design belongs to [Write the ADR that moves one suborg at a time from git records to the Kore API](https://github.com/corekraft/kore/issues/5221). The namespace of each service belongs to [Make one namespace for each service with tenant, organization, product and team labels](https://github.com/corekraft/kore/issues/5223). Two delivery checks still hard-code the old `<service>--<environment>` form. They belong to [Make the delivery checks read the service namespace name from the Service record](https://github.com/corekraft/kore/issues/5303).
