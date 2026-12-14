---
status: active
summary: Mesh and network security runs the Istio ambient mesh that gives workloads mutual TLS and a peer identity, enrols application namespaces and the gateway data plane in it, and owns each trade-off that lets traffic past its inbound capture; it never decides authorization, tenant NetworkPolicy or ingress routes.
last-verified: 2026-11-29
owns:
  [
    "docs/domains/mesh-security/**",
    "docs/domains/mesh-security/threat-model.md",
    "infra/charts/platform-config/templates/mesh-policy.yaml",
    "infra/environments/*/values/istio*.yaml",
    "infra/environments/*/values/ztunnel.yaml",
    "infra/environments/*/values/mirror/istio*.yaml",
    "infra/environments/*/values/mirror/ztunnel.yaml",
    "infra/policies/gatekeeper/templates/koremeshenrollment.yaml",
    "infra/policies/gatekeeper/constraints/koremeshenrollment.yaml",
    "infra/policies/gatekeeper/tests/meshenrollment.yaml",
    "infra/policies/gatekeeper/tests/objects/mesh-*.yaml",
    "tools/kore/integration/platform/ztunnel-render.spec.ts",
    "tools/kore/integration/platform/gateway-mesh-enrollment.spec.ts",
    "tools/kore/integration/config/mesh-policy-database-port.spec.ts",
    "tools/*/integration/contracts/mesh-security/**",
  ]
---

# Mesh and network security

Every workload on the platform talks to every other over mutual TLS, and each
connection carries the caller's identity. Mesh and network security is the
domain that makes that hold: it runs the Istio ambient mesh (istiod, the CNI
node agent and ztunnel), enrols namespaces and pods in it, keeps the mesh's
peer-authentication policy STRICT, and owns every place where traffic is let
past ztunnel's inbound capture, with the trade-off each one carries.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **Ambient mutual TLS with a peer identity** (capability `ambient-mesh-mtls`).
  istiod, istio-cni and ztunnel run as pinned platform releases, and ztunnel
  carries every enrolled workload's traffic over mutual TLS with its SPIFFE
  identity. `kore-system` is STRICT with a default-deny policy, and only the
  gateway's listener port is let in (the database listener's port, behind
  `database-routes`, is undecided; see Open questions). Decided by
  [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md) and kept by
  [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md#decision),
  which replaced Istio as the ingress but kept ztunnel "for workload identity,
  mTLS, tenant isolation, and the peer identity OPA receives".
- **Application namespaces enrolled in the mesh**
  (capability `app-namespace-ambient-enrollment`). Each application namespace
  carries `istio.io/dataplane-mode: ambient`, applied idempotently by one owner,
  and the `KoreMeshEnrollment` rule audits every Namespace for the label.
  Database pods opt out with `istio.io/dataplane-mode: none`, because their
  operator is not meshed. Decided by
  [Application namespaces are created and enrolled by `kore app up`](decisions/0025-application-namespace-ambient-enrollment.md).
- **The gateway data plane enrolled in the mesh**
  (capability `gateway-mesh-enrollment`). Only the agentgateway data-plane pod
  joins the mesh, not `kore-system`, so the gateway reaches STRICT workloads
  over mutual TLS with the stable identity
  `spiffe://cluster.local/ns/kore-system/sa/kore-gateway`. A second
  PeerAuthentication keeps the pod STRICT except on its listener port, which is
  PERMISSIVE for the load balancer's plaintext connection. Decided by
  [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md)'s
  addendum of 2026-11-15, behind the `agentgateway-mesh-enrollment` flag.
- **The data-plane scrape bypass** (capability `gateway-scrape-bypass`). With
  the `agentgateway-data-plane-scrape-bypass` flag on, the agentgateway
  data-plane pods carry `ambient.istio.io/bypass-inbound-capture: "true"`, so
  Prometheus's plaintext scrape reaches them. ztunnel then no longer captures
  those pods' inbound traffic, so `kore-system`'s STRICT default and its
  default-deny policy no longer gate them (#2118, PR #2127). Decided by
  [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md#decision)'s
  refinement of 2026-12-02 (#2509), which sets the flag off in every committed
  overlay.

## What it does not offer

- **Mesh enrollment of the platform's own namespaces.** Mesh and network
  security does not offer it today: `kore-system`, `kore-registry`,
  `observability` and `opa-system` stay exempt from `KoreMeshEnrollment`
  until each is enrolled deliberately with live evidence
  ([Application namespaces are created and enrolled by `kore app up`](decisions/0025-application-namespace-ambient-enrollment.md#decision)).
  Each would come as a filed capability request.
- **Waypoint proxies, or layer-7 policy inside the mesh.** Mesh and network
  security does not offer it today; it would come as a filed capability
  request. Request-level authorization is Identity and access's OPA
  authorizer ([Derive identity from ServiceAccounts and layer authorization](../identity/decisions/0007-workload-identity-and-layered-authorization.md)).
- **Enforcing an app's declared egress.** Mesh and network security does not
  offer it today. #1583, Suborg tenancy's item, first writes the ADR that picks
  the mechanism. If that ADR picks the mesh, the enforcement comes as a filed
  capability request against this domain.
- **A second mesh, or replacing ztunnel.** Mesh and network security does not
  offer it today. Replacing the mesh is a separate idea, raised only with
  evidence
  ([agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md#decision)).

## Next to other domains

- **Identity and access** consumes the peer identity the mesh carries: native
  Istio policy checks the caller, then OPA receives the peer identity in the
  `x-forwarded-client-cert` header and decides on request context ([Derive identity from ServiceAccounts and layer authorization](../identity/decisions/0007-workload-identity-and-layered-authorization.md), [Enforce workload identity natively before OPA](../identity/decisions/0014-native-identity-before-opa.md), [Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](../identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md)).
  Identity owns those policies and the authorizer; this domain
  owns the mTLS and the identity on the wire.
- **Suborg tenancy** isolates tenants per namespace by mesh, NetworkPolicy,
  quotas and admission ([Isolate tenants by namespace in one shared cluster](../suborgs/decisions/0037-tenant-isolation-by-namespace.md)).
  It owns the Organization composition that creates and labels each suborg's
  namespace ([A suborg is the namespace, quota and trust boundary of its services](../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md), accepted), its NetworkPolicy (`suborg-network-policy`)
  and declared egress (#1583). This domain owns what the ambient label means
  and the rule that audits it. #1238, which proves on a live cluster whether
  NetworkPolicy is enforced for enrolled and unenrolled pairs, sits here as the
  mesh half of that question.
- **Name serving** owns the gateway: its listeners, routes and the
  `gateway.yaml` template where the enrollment label and the bypass annotation
  render. This domain owns the decision to enrol the data plane and to bypass
  its capture, the mesh policy beside it (`mesh-policy.yaml`) and its tests.
- **Telemetry** owns the mesh's metrics pipeline, the Istio `Telemetry`
  resource and the mesh-identity dashboard, and proves mesh identity in metrics
  ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](../telemetry/decisions/0062-telemetry-proofs-and-mesh-identity.md)). Telemetry owns the signals, so it is the one that files a request
  against this domain when a scrape needs to reach a meshed pod.
- **Signals and alerts** owns the alert rules, which read Telemetry's signals.
  It files a request here only when an alert needs a signal past the mesh that
  Telemetry cannot provide (the [Product Lanes Plan](../../../infra/plans/18-product-lanes.md)'s domain map decisions).
- **Admission policy** owns the Gatekeeper engine and the audit-first
  promotion procedure ([Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md), [Evidence for identity and policy enforcement](../policy/decisions/0059-identity-policy-evidence.md)). This domain owns the
  `KoreMeshEnrollment` rule itself, as each domain owns its own constraints
  (context map, Admission policy).
- **Catalog engine** installs the mesh's releases in the catalog's order;
  their entries live in `infra/catalog/components.yaml`, which it owns.

## Invariants

- **One owner for the enrollment label.** Each application namespace is created
  and labelled by one owner, idempotently, and no Helm release passes
  `--create-namespace`
  ([Application namespaces are created and enrolled by `kore app up`](decisions/0025-application-namespace-ambient-enrollment.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **STRICT by default.** Workload-to-workload traffic stays STRICT mutual TLS,
  and the enrolled gateway pod stays STRICT except on its listener port, which
  is PERMISSIVE
  ([agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md)
  addendum of 2026-11-15: "stays STRICT and sets `PERMISSIVE` for the listener
  port only"). The database listener's port is the one exception the chart
  renders today, and no accepted ADR decides it yet (see Open questions).
- **Applications use standard APIs only.** An app's charts name no Istio
  resource or `GatewayClass`; Istio-specific resources stay
  infrastructure-owned
  ([Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Applications use
  open standards).
- **Enrollment is audited before it is enforced.** `KoreMeshEnrollment` stays
  in `dryrun` until promotion follows recorded zero-violation evidence
  ([Application namespaces are created and enrolled by `kore app up`](decisions/0025-application-namespace-ambient-enrollment.md#decision),
  [Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md);
  [AGENTS.md](../../principles/platform/README.md), A change activates in stages, each on proof).
- **A change to the mesh ships dark and turns on from proof.** A change to
  what the mesh captures or enrols declares a safety pattern, and its flag
  turns on only through `harness flag activate` after a recorded live-run
  outcome for that flag and environment
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **Pinned.** istiod, istio-cni and ztunnel run at exact chart versions and
  digest-pinned images
  ([Platform principles](../../principles/platform/README.md), Pin everything).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `infra/charts/platform-config/templates/mesh-policy.yaml`: the
  PeerAuthentication and AuthorizationPolicy resources of `kore-system`. The
  rest of `platform-config` is for the charters next door: the context map
  starts Operator portal and GitOps from `platform-config/**`, so the two
  lanes settle the line when portal drafts its charter.
- The mesh's values in `infra/environments/`: `istiod`, `istio-cni` and
  `ztunnel`, in `common` and in each environment's `mirror`, and the local
  `istio-cni` values. The istiod values also name Identity and access's OPA
  authorizer and Telemetry's tracing collector as extension providers; those
  domains file a request to change them. The context map starts Local environment from
  `infra/environments/local/**`; the two lanes settle the local file when its
  charter is drafted.
- The `KoreMeshEnrollment` template, constraint and tests under
  `infra/policies/gatekeeper/`. The context map starts Admission policy from
  `infra/policies/gatekeeper/**`; the two lanes settle the line when its
  charter is drafted.
- The mesh's integration specs: the ztunnel render, the gateway's mesh
  enrollment and the mesh policy's database port.
- `tools/*/integration/contracts/mesh-security/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: `tools/kore/src/platform/enrollment.ts` applies the mesh label
  beside the Policy Controller inclusion label (Images, [Inventory running platform images before the gate opens](../images/decisions/0056-platform-image-inventory.md)) and the
  shared Gateway label (Name serving, [The shared Gateway admits routes only from platform-labelled namespaces](../name-serving/decisions/0134-the-shared-gateway-admits-routes-only-from-platform-labelled-namespaces.md)), and `tools/kore/src/app/install.ts`
  creates the reference app's namespace beside its releases. Each is one module
  serving three domains, so this charter names them and claims neither. The
  ideas `docs/ideas/0005-*` and `0096-*` stay with the ideas folder.

## Capability requests

Mesh and network security files no requests yet. Requests filed against it
come from Suborg tenancy (#1583, if its ADR picks the mesh), Telemetry (a
scrape past the mesh, as #2118 was), Signals and alerts (only for a signal
past the mesh that Telemetry cannot provide) and Identity and access
(the peer identity, [Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](../identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md)). Capabilities found while drafting this charter
are filed as requests against this domain:

- #2509 is answered: [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md)'s refinement of 2026-12-02 decides the data-plane
  scrape bypass and its trade-off, so it is the capability `gateway-scrape-bypass`.

## Open questions

- **The database listener's PERMISSIVE port.** Behind `database-routes`,
  `mesh-policy.yaml` also sets the database listener's port to PERMISSIVE on
  the gateway pod, and admits it in `gateway-allow-https` (PR #1477). [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md)'s
  addendum names the listener port only, and
  [The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](../name-serving/decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md),
  Name serving's decision for the database listener, is accepted and does not
  name the mesh port. It should state this port, or a refinement of [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md)
  should.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Application namespaces are created and enrolled by `kore app up`](decisions/0025-application-namespace-ambient-enrollment.md)
(`accepted`). It moves into `decisions/` here with #2424. [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md), which
binds four domains, stays platform-wide; [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md) is Name serving's.
