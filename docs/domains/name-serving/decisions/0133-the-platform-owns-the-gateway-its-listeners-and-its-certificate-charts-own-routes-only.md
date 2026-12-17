---
status: accepted
summary: The platform owns the shared Gateway in kore-system, its listeners and its wildcard certificate; a service chart owns only its routes, and keeps its own Gateway only until its routes move onto the platform Gateway.
date: 2026-11-30
last-verified: 2026-12-17
---

# ADR 0133: The platform owns the Gateway, its listeners and its certificate; charts own routes only

Source: [`infra/plans/15-next-horizon.md` § Step 5](../../../../infra/plans/15-next-horizon.md#step-5-platform-argo-cd-delivery-from-git)

Refines: [The k3d Gateway answers through a node port behind the load balancer](../../local-environment/decisions/0085-k3d-gateway-answers-through-a-node-port.md).

## Status

Accepted on 2026-11-30 by the owner on [issue #2551](https://github.com/corekraft/kore/issues/2551), as written, and confirmed on 2026-12-02. Proposed 2026-11-19.

## Context

The golden-path and Backstage charts each say the platform Gateway in
`kore-system` "is not touched, so it keeps one owner". That wording predates
the shared platform Gateway that [Local names resolve through platform DNS and one loopback entry point](../../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)
puts behind `*.platform.<domain>`. The shared Gateway needs one owner for its
listeners and its certificate, and the service charts need to attach routes to
it without creating a Gateway each.

[The k3d Gateway answers through a node port behind the load balancer](../../local-environment/decisions/0085-k3d-gateway-answers-through-a-node-port.md) fixes the Gateway's
Service port and node port in the platform chart's overlay, and the platform
chart already owns the Gateway resource. Nothing yet says who owns the listeners
added to it or its wildcard certificate.

## Decision

- **The platform owns the Gateway.** The platform chart in `kore-system` owns the
  Gateway resource, each of its listeners (their hostnames, ports and TLS), and
  the certificates those listeners serve. A service chart may not change them.
- **Charts own routes.** A service chart owns its HTTPRoutes and attaches them
  to a platform listener. Until its routes move onto the platform Gateway, a
  service chart keeps its own Gateway; that Gateway is the one the next expand
  step removes, not a second owner of the platform's listeners.
- **The wildcard is a listener.** A Gateway listener holds one hostname, so the
  platform organization's wildcard is a second HTTPS listener on the Gateway's
  existing port, with its own certificate from the local CA. The `kore.local`
  listener is unchanged.
- **The Service keeps the listener's port.** Where the overlay publishes the
  Gateway as a NodePort, the flag `platform-shared-gateway` exposes the standard
  port 443 on the Service and reaches the unchanged listener through its
  `targetPort`. The node port is unchanged, so the load balancer's existing
  mapping still reaches the Gateway.

This replaces the "not touched, so it keeps one owner" wording in the
golden-path and Backstage charts' comments.

## Consequences

- A change to a Gateway listener, to its Service or to its certificate is a
  platform change, reviewed as one. A service chart's pull request touches only
  its routes.
- The shared Gateway's listeners are dark until `platform-shared-gateway` is
  turned on. With the flag off the rendered Gateway and Service are unchanged.
- Narrowing the shared listener to platform-labelled namespaces is not decided
  here; it is a later step, before the flag turns on. [The shared Gateway admits routes only from platform-labelled namespaces](0134-the-shared-gateway-admits-routes-only-from-platform-labelled-namespaces.md) decides it.

## Refinement, 2026-12-17: public names take one ACME certificate for each environment

[One ACME certificate for each environment, with the solver chosen for each name](0301-one-acme-certificate-for-each-environment-with-the-solver-chosen-for-each-name.md) refines this decision for the public names of kore-nonprod and kore-prod. Those names move into one Certificate for each environment, issued by an ACME issuer. The names from the in-cluster CA, such as kore-platform-wildcard, keep their own certificate. Name serving owns each Certificate, and Names and certificates keeps the issuers. The refinement applies once that decision is accepted.
