---
status: accepted
summary: The shared Gateway's listeners admit routes only from namespaces labelled platform.kore.dev/shared-gateway="true", which the platform charts and the delivery ApplicationSet set while platform-shared-gateway is on.
date: 2026-11-30
last-verified: 2026-12-02
---

# ADR 0134: The shared Gateway admits routes only from platform-labelled namespaces

Source: issue #1207, under #1194 (local names, shared Gateway).

Refines: [The platform owns the Gateway, its listeners and its certificate; charts own routes only](0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md), which left the narrowing of allowed routes to a later step before the flag turns on.

## Status

Accepted on 2026-11-30 by the owner on [issue #2551](https://github.com/corekraft/kore/issues/2551), as written, including the section "Proposed change: who labels the reference namespace and the portal", and confirmed on 2026-12-02. Proposed 2026-11-19.

## Context

A Gateway listener with `allowedRoutes.namespaces.from: All` admits a route from
any namespace. So a route in any namespace could claim a hostname the platform
holds, such as the platform organization's wildcard, and the Gateway would
attach it. [Bring organization domains by delegation, with one platform default zone each](../../names-certificates/decisions/0042-organization-domains-by-delegation.md)'s hostname-owner rule needs the Gateway to admit only the
namespaces the platform owns.

## Decision

- **The label.** A namespace the platform owns carries
  `platform.kore.dev/shared-gateway: "true"`. The key lives in the
  `platform.kore.dev/` prefix the platform already uses for its namespace
  labels, such as `platform.kore.dev/secret-source`.
- **The listeners.** While `platform-shared-gateway` is on, each HTTPS listener
  of the shared Gateway admits routes with `from: Selector`, matching that label.
  With the flag off the listeners keep `from: All`, so the rendered Gateway is
  unchanged.
- **Who sets it.** The platform chart `kore-platform-config` labels `kore-system`,
  where the Gateway lives. The golden-path ApplicationSet labels each app
  namespace it creates, through the sync's managed namespace metadata, while the
  flag is on. Both act only while the flag is on.
- **Other platform namespaces.** The registry, observability, Backstage, Keycloak
  and Argo CD namespaces need the label before any route of theirs attaches to
  the shared Gateway. That is not decided here: Helm's `--create-namespace`
  cannot set labels ([Application namespaces are created and enrolled by `kore app up`](../../mesh-security/decisions/0025-application-namespace-ambient-enrollment.md)), so who applies the label to each of them is an
  open question for the step that first attaches such a route.

## Proposed change: who labels the reference namespace and the portal

Found by the sixth #1210 run (#1350): the `reference` namespace was unlabelled,
so its route (host `kore.local`, parent `kore-gateway`) was refused with
`NoMatchingListenerHostname`. The proposal, for the owner to accept or change:

- **Application namespaces** (`reference`, any `kore app up` application):
  `kore app up` already applies each namespace to set the mesh and admission
  labels ([Application namespaces are created and enrolled by `kore app up`](../../mesh-security/decisions/0025-application-namespace-ambient-enrollment.md), [Application namespace image admission](../../images/decisions/0032-application-namespace-image-admission.md)), so it adds the shared-gateway label to the same
  manifest while `platform-shared-gateway` is on. No chart value is passed, the
  workload chart renders the same, and the flag off applies the namespace
  exactly as before.
- **Catalog components with a route** (the portal's `backstage` namespace): a
  catalog component sets `sharedGatewayRoutes`, and platform enrollment labels
  its namespace under the field manager `kore-shared-gateway-enrollment` while
  the flag is on, and releases the label when it goes off. This follows
  `meshEnrolled` ([Inventory running platform images before the gate opens](../../images/decisions/0056-platform-image-inventory.md)), since Helm's `--create-namespace` cannot label.
  The other platform namespaces stay open until one of them attaches a route.
- **A test** renders every route-bearing chart with the flag on and fails when a
  route on the shared Gateway sits in a namespace no owner labels.

## Consequences

- A route from a namespace without the label is not admitted by the shared
  Gateway. Today no HTTPRoute attaches to the shared Gateway: the golden-path and
  Backstage charts still use their own Gateways, so narrowing locks nothing out.
- The label is only as strong as the rights to set it. A right to patch
  namespace labels would let a workload admit itself, so the label is a
  preventive layer, not a boundary on its own. The hostname-owner constraint
  (#1194, slice 6) is the second layer and starts in audit mode.
- The label is a platform-owned key. It is not a tenant or organization label,
  so it does not change [Cap organization depth at four and label namespaces by tenant and organization](../../suborgs/decisions/0038-organization-hierarchy-depth-and-labels.md)'s rule for those labels.
