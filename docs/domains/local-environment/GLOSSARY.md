---
status: active
summary: The terms Local environment uses in its own sense, from the local cluster and its overlay to the cluster lock and the host lease; shared terms link to the context map.
last-verified: 2026-11-30
---

# Local environment glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the flag terms (feature flag, environment flag, proof run), the
delivery loop terms (two-way door, safety pattern) and the app model terms
(service, app record). The progress terms of the
[root glossary](../../../GLOSSARY.md#progress-and-evidence), _live_ and _built_,
bound what a local run counts for: a local run never counts above _built_. A
word with another meaning elsewhere is listed as a pair under
[Terms with two meanings](../context-map.md#terms-with-two-meanings).

**Local environment**:
The one k3d cluster, `kore-local`, that `kore local up` converges on a
developer's machine. It is reached through the local context and built from the
local overlay ([ADR 0076](../../decisions/0076-k3d-replaces-minikube.md#decision)).
_Avoid_: Dev cluster, Minikube cluster

**Local overlay**:
The folder `infra/environments/local`: its environment file, the component
values and the SOPS documents the local environment reads. Its provider is `k3d`.
_Avoid_: Local config, dev values

**Local context**:
The kube context a local mutation names, `k3d-kore-local`. A mutation names it
rather than taking the current context
([AGENTS.md](../../../AGENTS.md#safety), Read-only by default, explicit to mutate).
_Avoid_: Current context, default context

**Local up**:
`kore local up`. It converges the local environment from a fresh or an existing
profile and resumes a partial run, so a rerun is safe
([AGENTS.md](../../../AGENTS.md#platform), It just works).
_Avoid_: Local start, boot

**Profile**:
What a local environment keeps on the machine: its cluster and the state kept
for it. `kore local up` converges it from a fresh or an existing profile.
_Avoid_: Cluster state, dev state

**Cluster lock**:
The host file `~/.kore/locks/<cluster>.lock` that serializes mutations of one
local cluster across every worktree that shares it. A mutation waits for a live
holder, names the holder, then is refused if the wait runs out
([ADR 0094](../../decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
_Avoid_: Lease, cluster mutex

**Host lease**:
The host file `~/.kore/locks/host-lease.lock`. `kore local up` and the live
integration specs take it before their cluster lock, and `session spawn`
refuses a new writer while it is held
([ADR 0094](../../decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
_Avoid_: Host lock, machine lock

**Shared cluster**:
A local cluster that more than one worktree points at. The worktrees share its
cluster lock and host lease, so they share its mutations
([ADR 0094](../../decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
_Avoid_: Shared environment, multi-worktree cluster

**Host port mapping**:
One entry of the overlay's `k3d.ports`: a host port, the load balancer port it
maps to, and the feature flag that gates it
([ADR 0085](../../decisions/0085-k3d-gateway-answers-through-a-node-port.md#decision)).
_Avoid_: Port forward (the registry's port-forward is retired by
[ADR 0145](../../decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md#decision))
