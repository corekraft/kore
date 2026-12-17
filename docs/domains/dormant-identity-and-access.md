---
status: active
summary: The dormant Identity and access domain: its ADR evidence, its boundaries with the domains that have lanes, its code paths and its paused items.
last-verified: 2026-12-12
owner: platform
---

# Identity and access (`identity`)

Part of the [Context map](context-map.md).

People sign in through the platform's Keycloak, and workloads are identified
by mesh principals and authorized by native policy, then by the OPA
authorizer on request context.

- Evidence: [Derive identity from ServiceAccounts and layer authorization](identity/decisions/0007-workload-identity-and-layered-authorization.md), [Enforce workload identity natively before OPA](identity/decisions/0014-native-identity-before-opa.md), [Deploy the tested OPA bundle from the chart](identity/decisions/0018-opa-bundle-chart-single-source.md), [Give each tenant its own Keycloak with groups mirroring organizations](identity/decisions/0040-keycloak-human-identity.md), [Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md), [Run a Keycloak for the platform organization's operators](identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md).
- Next to the 16: Mesh and network security carries the peer identity that
  identity consumes ([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md)). The golden-path kit's signed-in BFF (#1841)
  uses sign-in; it does not own it.
- Code: `infra/charts/keycloak-operator/**`, `keycloak-provider/**`,
  `platform-keycloak/**` and `opa-authorizer/**` under `infra/charts/`,
  `infra/policies/opa/**`, `tools/kore/src/config/identity.ts`, and the
  `identity*`, `keycloak-*`, `authorizer*` and `opa-decision-path*` modules in
  `tools/kore/src/platform/`. The golden-path sign-in checks
  (`golden-path-signin*`, `signin-*`) stay with the kit.
- Items: OpenFGA (#1138 to #1143), paused.
