---
status: active
summary: The terms Mesh and network security uses in its own sense, from the ambient mesh and ztunnel to mesh enrollment, inbound capture and its bypass; shared terms link to the context map.
last-verified: 2026-11-29
---

# Mesh and network security glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the flag terms (feature flag, environment flag, flag manifest,
proof run) and the app model terms (service, suborg, suborg namespace). A word
with another meaning elsewhere is listed as a pair under
[Terms with two meanings](../context-map.md#terms-with-two-meanings).

**Ambient mesh**:
Istio in ambient mode: istiod as the control plane, the istio-cni node agent
and a ztunnel on each node, with no sidecar in any pod. It gives every enrolled
workload mutual TLS and a peer identity (ADR 0006). It no longer serves
ingress; agentgateway does (ADR 0081).
_Avoid_: Service mesh sidecar, Istio gateway

**ztunnel**:
The per-node proxy of the **Ambient mesh**. It captures each enrolled pod's
traffic, wraps it in mutual TLS and presents the pod's identity to the other
side.
_Avoid_: Sidecar, waypoint

**Mesh enrollment**:
Putting a namespace or a pod in the **Ambient mesh** with the label
`istio.io/dataplane-mode: ambient`; the value `none` keeps a pod out even when
its namespace is enrolled. Application namespaces are enrolled by one owner
(ADR 0025), and the agentgateway data-plane pod alone by its own flag
(ADR 0081). Not Policy Controller enrollment, which is Images' inclusion label
for image admission (ADR 0056), nor the shared Gateway's namespace label (ADR
0134).
_Avoid_: Injection, onboarding

**Peer identity**:
The SPIFFE identity of the workload on the other end of a mutual TLS
connection, such as `spiffe://cluster.local/ns/kore-system/sa/kore-gateway`,
taken from its namespace and ServiceAccount. Identity and access's policies
and the OPA authorizer read it (ADRs 0007, 0066); this domain carries it.
_Avoid_: Caller token, user identity

**STRICT mode**:
A PeerAuthentication mode under which an enrolled workload accepts only
mutual TLS, so a plaintext connection is refused. It is the default for
workload-to-workload traffic.
_Avoid_: Enforced mTLS

**Listener exemption**:
The one port set to PERMISSIVE on the enrolled gateway pod, by the
PeerAuthentication `kore-gateway-listener`, so the load balancer's plaintext
connection reaches the listener while every other port stays in **STRICT
mode** (ADR 0081, addendum of 2026-11-15). Behind `database-routes`, the
database listener's port is also PERMISSIVE, which no accepted ADR decides yet
(ADR 0136 is accepted and names no mesh port).
_Avoid_: Permissive gateway, mTLS opt-out

**Inbound capture**:
**ztunnel** taking over the traffic that arrives at an enrolled pod, so the
pod's PeerAuthentication and AuthorizationPolicy decide whether it gets in.
_Avoid_: Interception

**Capture bypass**:
The pod annotation `ambient.istio.io/bypass-inbound-capture: "true"`, which
stops **Inbound capture** for that pod while its outbound traffic stays in the
mesh. Inbound traffic then reaches the pod with no mutual TLS and no policy
check. The agentgateway data-plane pods carry it only with
`agentgateway-data-plane-scrape-bypass` on, so that Prometheus's plaintext
scrape reaches them (#2118). Decided by ADR 0081's refinement of 2026-12-02
(#2509).
_Avoid_: Scrape exemption, mesh bypass

**Mesh enrollment audit**:
The Gatekeeper rule `KoreMeshEnrollment`, which reports every Namespace without
the ambient label, apart from the system and platform namespaces it exempts.
It stays in `dryrun` until promotion follows recorded zero-violation evidence
(ADRs 0017, 0025).
_Avoid_: Mesh admission, mesh policy
