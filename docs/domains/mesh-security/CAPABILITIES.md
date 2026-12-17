---
status: active
summary: The capabilities Mesh and network security offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the data-plane scrape bypass is decided by "agentgateway replaces Istio ingress"'s refinement of 2026-12-02 (#2509).
last-verified: 2026-12-02
capabilities:
  [
    {
      id: ambient-mesh-mtls,
      title: Ambient mutual TLS with a peer identity,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: the ambient mesh is a platform release since “Use Istio ambient as the Gateway API implementation” (2026-09-12), before “Live proof gates activation, not merge” put changes behind flags",
      products: [mesh-security, identity, telemetry, suborgs, suborg-sandbox],
      items: [1238],
      decided-by: [6, 81],
      environments: {},
    },
    {
      id: app-namespace-ambient-enrollment,
      title: Application namespaces enrolled in the ambient mesh,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: built with “Application namespaces are created and enrolled by `kore app up`” (2026-11-08), before “Live proof gates activation, not merge” put changes behind flags",
      products: [mesh-security, suborgs, golden-path],
      items: [],
      decided-by: [25],
      environments: {},
    },
    {
      id: gateway-mesh-enrollment,
      title: The gateway data plane enrolled in the ambient mesh,
      status: decided,
      flag: agentgateway-mesh-enrollment,
      products: [mesh-security, name-serving, identity, names-on-vps],
      items: [208],
      decided-by: [81],
      environments: { local: "idea 0005 outcome, live run 2026-11-15 (#208)" },
    },
    {
      id: gateway-scrape-bypass,
      title: The agentgateway data-plane scrape bypass,
      status: decided,
      flag: agentgateway-data-plane-scrape-bypass,
      products: [mesh-security, telemetry, signals-alerts],
      items: [2118],
      decided-by: [81],
      environments: {},
    },
  ]
---

# Mesh and network security capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## ambient-mesh-mtls

istiod, istio-cni and ztunnel run as pinned platform releases. ztunnel carries
every enrolled workload's traffic over mutual TLS with its SPIFFE identity, the
identity Identity and access's policies and OPA read. `kore-system` is STRICT
with a default-deny policy, and only the gateway's listener port is let in
(`infra/charts/platform-config/templates/mesh-policy.yaml`). The database
listener's port behind `database-routes` is undecided; see the charter's Open
questions.

- **Decided by** [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md)
  (accepted), which chose Istio ambient for the mesh, mutual TLS and workload
  identity, and [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md#decision)
  (accepted), which kept ztunnel "for workload identity, mTLS, tenant isolation,
  and the peer identity OPA receives" when agentgateway took over ingress.
- **Flag:** none. The mesh is older than flags: it has run since [Use Istio ambient as the Gateway API implementation](../../decisions/0006-istio-ambient-gateway-api.md),
  before [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md) put changes behind flags.
- **Products:** Mesh and network security itself; Identity and access, which
  reads the peer identity ([Derive identity from ServiceAccounts and layer authorization](../identity/decisions/0007-workload-identity-and-layered-authorization.md), [Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](../identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md)); Telemetry, which proves mesh
  identity in metrics ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](../telemetry/decisions/0062-telemetry-proofs-and-mesh-identity.md)); Suborg tenancy, which isolates tenants partly
  by the mesh ([Isolate tenants by namespace in one shared cluster](../suborgs/decisions/0037-tenant-isolation-by-namespace.md)); and A suborg is a safe sandbox, which proves that
  isolation end to end.
- **Items:** #1238 (paused): a live test of whether NetworkPolicy is enforced
  for an enrolled and an unenrolled pair, answering [Isolate tenants by namespace in one shared cluster](../suborgs/decisions/0037-tenant-isolation-by-namespace.md)'s mesh-versus-NetworkPolicy
  question.
- **Environments:** none activated; it has no flag.

## app-namespace-ambient-enrollment

Each application namespace carries `istio.io/dataplane-mode: ambient`, applied
idempotently by its one owner, and the `KoreMeshEnrollment` Gatekeeper rule
audits every Namespace for it in `dryrun`. Database pods opt out with
`istio.io/dataplane-mode: none`, which a pod label sets over the namespace's.

- **Decided by** [Application namespaces are created and enrolled by `kore app up`](decisions/0025-application-namespace-ambient-enrollment.md)
  (accepted). [A suborg is the namespace, quota and trust boundary of its services](../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) (accepted) moves a suborg's namespace and its label to
  the Organization composition, which Suborg tenancy owns; the label's meaning
  and its audit stay here.
- **Flag:** none. It was built with [Application namespaces are created and enrolled by `kore app up`](decisions/0025-application-namespace-ambient-enrollment.md), before [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md) put changes
  behind flags.
- **Products:** Mesh and network security itself; Suborg tenancy, whose
  namespaces carry the label; Golden-path app kit, whose workloads run in them.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## gateway-mesh-enrollment

Only the agentgateway data-plane pod joins the mesh, not `kore-system`, so the
gateway reaches STRICT workloads over mutual TLS as
`spiffe://cluster.local/ns/kore-system/sa/kore-gateway`. A second
PeerAuthentication, `kore-gateway-listener`, keeps the pod STRICT except on its
listener port, which is PERMISSIVE for the load balancer's plaintext connection.

- **Decided by** [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md)'s
  addendum of 2026-11-15 (accepted).
- **Flag:** `agentgateway-mesh-enrollment`, declared in
  `infra/catalog/flags.yaml`. It is on in local and off on vps and in
  managed-example.
- **Products:** Mesh and network security itself; Name serving, whose gateway
  it enrols; Identity and access, whose identity chain runs through it
  ([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](../identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md)); Names serve on vps, which serves names through it end to end.
- **Items:** #208 (the identity chain re-proven behind agentgateway, closed with
  a confirmed outcome).
- **Environments:** local, from idea 0005's confirmed live run of 2026-11-15
  (#208).

## gateway-scrape-bypass

With `agentgateway-data-plane-scrape-bypass` on (it requires
`agentgateway-data-plane-metrics`), the agentgateway data-plane pods carry
`ambient.istio.io/bypass-inbound-capture: "true"`. ztunnel then stops capturing
their inbound traffic, so Prometheus's plaintext scrape reaches `/metrics` on
port 15020, and `kore-system`'s STRICT default, its default-deny and the
listener-only PERMISSIVE rule no longer gate their inbound. Outbound stays
captured.

- **Decided by** [agentgateway replaces Istio ingress](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md)'s
  refinement of 2026-12-02 (accepted), which limits the bypass to the
  data-plane pods, states that it renders only with both flags on, and records
  the trade-off and the in-mesh caller check before it turns on outside `local`.
- **Flag:** `agentgateway-data-plane-scrape-bypass`, declared in
  `infra/catalog/flags.yaml`. It is off in every committed overlay and requires
  `agentgateway-data-plane-metrics`.
- **Products:** Mesh and network security itself; Telemetry, whose Prometheus
  scrape of the data plane it allows; Signals and alerts, which read the `up`
  series that scrape produces.
- **Items:** #2118 (the bypass, built in PR #2127); the decision is #2509.
- **Environments:** none activated. Idea 0096 confirmed the scrape in local on
  2026-11-28; that is not a recorded flag activation.
