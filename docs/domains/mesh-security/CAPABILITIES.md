---
status: active
summary: The capabilities Mesh and network security offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the data-plane scrape bypass waits on #2509's decision.
last-verified: 2026-11-29
capabilities:
  [
    {
      id: ambient-mesh-mtls,
      title: Ambient mutual TLS with a peer identity,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: the ambient mesh is a platform release since ADR 0006 (2026-09-12), before ADR 0077 put changes behind flags",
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
      flag-reason: "Older than flags: built with ADR 0025 (2026-11-08), before ADR 0077 put changes behind flags",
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
  ]
---

# Mesh and network security capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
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

- **Decided by** [ADR 0006](../../decisions/0006-istio-ambient-gateway-api.md)
  (accepted), which chose Istio ambient for the mesh, mutual TLS and workload
  identity, and [ADR 0081](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md#decision)
  (accepted), which kept ztunnel "for workload identity, mTLS, tenant isolation,
  and the peer identity OPA receives" when agentgateway took over ingress.
- **Flag:** none. The mesh is older than flags: it has run since ADR 0006,
  before ADR 0077 put changes behind flags.
- **Products:** Mesh and network security itself; Identity and access, which
  reads the peer identity (ADRs 0007, 0066); Telemetry, which proves mesh
  identity in metrics (ADR 0062); Suborg tenancy, which isolates tenants partly
  by the mesh (ADR 0037); and A suborg is a safe sandbox, which proves that
  isolation end to end.
- **Items:** #1238 (paused): a live test of whether NetworkPolicy is enforced
  for an enrolled and an unenrolled pair, answering ADR 0037's mesh-versus-NetworkPolicy
  question.
- **Environments:** none activated; it has no flag.

## app-namespace-ambient-enrollment

Each application namespace carries `istio.io/dataplane-mode: ambient`, applied
idempotently by its one owner, and the `KoreMeshEnrollment` Gatekeeper rule
audits every Namespace for it in `dryrun`. Database pods opt out with
`istio.io/dataplane-mode: none`, which a pod label sets over the namespace's.

- **Decided by** [ADR 0025](decisions/0025-application-namespace-ambient-enrollment.md)
  (accepted). ADR 0165 (proposed) moves a suborg's namespace and its label to
  the Organization composition, which Suborg tenancy owns; the label's meaning
  and its audit stay here.
- **Flag:** none. It was built with ADR 0025, before ADR 0077 put changes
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

- **Decided by** [ADR 0081](../name-serving/decisions/0081-agentgateway-replaces-istio-ingress.md)'s
  addendum of 2026-11-15 (accepted).
- **Flag:** `agentgateway-mesh-enrollment`, declared in
  `infra/catalog/flags.yaml`. It is on in local and off on vps and in
  managed-example.
- **Products:** Mesh and network security itself; Name serving, whose gateway
  it enrols; Identity and access, whose identity chain runs through it
  (ADR 0066); Names serve on vps, which serves names through it end to end.
- **Items:** #208 (the identity chain re-proven behind agentgateway, closed with
  a confirmed outcome).
- **Environments:** local, from idea 0005's confirmed live run of 2026-11-15
  (#208).

## Not yet a capability

- **The data-plane scrape bypass.** With `agentgateway-data-plane-scrape-bypass`
  on, the agentgateway data-plane pods bypass ztunnel's inbound capture, so
  Prometheus's plaintext scrape reaches them, and `kore-system`'s STRICT default
  and default-deny no longer gate their inbound (#2118, PR #2127). It is built,
  and idea 0096 confirmed it in local. No accepted ADR or closed decision item
  decides it, so it enters this list once #2509 does.
