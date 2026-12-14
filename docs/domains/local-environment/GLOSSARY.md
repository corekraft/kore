---
status: active
summary: The terms Local environment uses in its own sense, from the local cluster and its overlay to the environment lock and the host lease; shared terms link to the context map.
last-verified: 2026-11-30
---

# Local environment glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the flag terms (feature flag, environment flag, proof run), the
delivery loop terms (two-way door, safety pattern) and the app model terms
(service, app record). The progress terms of the
[factory glossary](../factory/GLOSSARY.md#progress-and-evidence), _live_ and _built_,
bound what a local run counts for: a local run never counts above _built_. A
word with another meaning elsewhere is listed as a pair under
[Terms with two meanings](../terms-with-two-meanings.md).
**Local environment**, **Local overlay**, **Profile**, **Host lease** and
**Environment lock** are used the same way by other domains, so the
[Shared domain terms: Operator portal to Kore CLI](../shared-domain-terms-operator-portal-to-kore-cli.md) defines them once; this
glossary's terms link there rather than repeat them.

**Local context**:
The kube context a local mutation names, `k3d-kore-local`. A mutation names it
rather than taking the current context
([Safety principles](../../principles/safety/README.md), Read-only by default, explicit to mutate).
_Avoid_: Current context, default context

**Local up**:
`kore local up`. It converges the local environment from a fresh or an existing
profile and resumes a partial run, so a rerun is safe
([Platform principles](../../principles/platform/README.md), It just works).
_Avoid_: Local start, boot

**Environment lock**:
The shared term, [defined in Shared domain terms: Operator portal to Kore CLI](../shared-domain-terms-operator-portal-to-kore-cli.md#from-kore-cli).
In a local environment it is the host file `~/.kore/locks/<cluster>.lock`, one
per local cluster, shared by every worktree that points at that cluster
([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
_Avoid_: Cluster lock, lease, cluster mutex

**Shared cluster**:
A local cluster that more than one worktree points at. The worktrees share its
environment lock and host lease, so they share its mutations
([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
_Avoid_: Shared environment, multi-worktree cluster

**Host port mapping**:
One entry of the overlay's `k3d.ports`: a host port, the load balancer port it
maps to, and the feature flag that gates it
([The k3d Gateway answers through a node port behind the load balancer](decisions/0085-k3d-gateway-answers-through-a-node-port.md#decision)).
_Avoid_: Port forward (the registry's port-forward is retired by
[The local registry is reached by name, and its port-forward is retired](../images/decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md#decision))
