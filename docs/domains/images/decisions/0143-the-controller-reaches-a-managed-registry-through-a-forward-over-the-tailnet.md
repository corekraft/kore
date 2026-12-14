---
status: accepted
summary: The controller reaches a managed cluster's in-cluster registry through a kubectl port-forward over that cluster's own kube context, which already runs over the tailnet, behind the registry-tailnet-forward flag, off in every overlay; the registry gets no listener of its own, and the push transport stays an owner decision for release images while application images use a pinned crane copy through the forward ("App delivery answers revise the bump judge, app flag activation and the copy transport").
date: 2026-11-20
last-verified: 2026-12-03
---

# ADR 0143: The controller reaches a managed registry through a forward over the tailnet

Refines [Worktrees sharing a cluster share its locks, tags and forward](../../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md), which gives the local registry forward an owner, and builds on [The vps environment targets the persistent k3s node as a managed cluster](../../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md), which makes the vps registry an in-cluster ClusterIP.

## Context

Kore reaches a k3d cluster's registry from the host through one `kubectl port-forward` on `127.0.0.1:30500`, started on the local context and owned by its worktree ([Worktrees sharing a cluster share its locks, tags and forward](../../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)). The forward is keyed by context, but `ensureRegistryForward` and `localRegistryReference` return early for any provider but k3d, so a managed environment never starts one.

The vps registry is `10.43.0.50:5000`, a ClusterIP that only the cluster reaches ([The vps environment targets the persistent k3s node as a managed cluster](../../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)). The controller reaches the cluster's API server over the tailnet, through the `kore-vps` context. Issue #1404 gap 3 asks for a path from the controller to that registry that does not expose it publicly.

## Decision

- **Reuse the forward, through the managed context.** The controller runs `kubectl --context <environment kube context> --namespace kore-registry port-forward service/oci-registry 30500:5000`, the same command the k3d forward runs. The API server is the endpoint the tailnet already carries, so the registry gets no listener, public or tailnet, and the node opens no port.
- **Scope is narrow.** The forward applies only to a `managed` environment whose `registry.address` is an IPv4 ClusterIP, and only when `registry-tailnet-forward` is on. A k3d environment keeps the path it has, and an external registry named by hostname keeps its reference and starts nothing.
- **The flag is dark.** `registry-tailnet-forward` is false in every overlay. The owner turns it on for the vps run and records the outcome for `harness flag activate` ([Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)), as the in-cluster CA and the k3s registry trust were turned on.
- **The forward keeps one owner record.** It is recorded at `~/.kore/registry-forward/<context>.json` like any other, so each context has its own owner and the stop rules of [Worktrees sharing a cluster share its locks, tags and forward](../../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md) apply unchanged.
- **Only a verified forward answers.** The forward is ready when `GET /v2/` answers over TLS verified against the registry's CA ([Serve the internal registry over TLS and verify it everywhere](0058-registry-transport-tls.md), read from the cluster's `oci-registry-tls` Secret). A forward to anything else never counts as ready.
- **Only references in the in-cluster registry use the forward.** With the flag on, `localRegistryReference` rewrites the host to `127.0.0.1:30500` for a reference that names `registry.address`, and nothing else. A release image on the mirror is returned unchanged and starts no forward. `verifyImage` takes the TLS path with the read credential and the registry CA for those references only, as the local environment does. With the flag off, both paths are what they were.
- **The registry's read credential goes only to the registry.** The credential helper answers any server with the credential it holds, so handing it to a mirror reference would send the registry's credential to another registry. The rule above keeps it off every reference outside the in-cluster registry.
- **The push transport is not decided here.** On k3d the bytes move by `docker exec` into a node's containerd ([Publish to the registry on k3d through the node's containerd client](0083-k3d-publishes-through-the-node-containerd-client.md)), and a k3s node has no docker node to exec into. How the controller pushes to the vps registry is an open owner decision; this ADR only makes the registry reachable from the controller, so `withPublishSession` stays refused for a managed environment.
- **One host port.** A k3d forward and a vps forward on the same controller share `127.0.0.1:30500`. The CA check makes a forward to the other registry not ready, and the start fails naming the port, so the collision fails closed. Moving the vps forward to another port is a later decision.

## Consequences

- With the flag off nothing changes: the k3d path, the managed-example path and the vps path are as they were, and no overlay turns anything on.
- The proof is owed on [#1404](https://github.com/corekraft/kore/issues/1404). On the controller, with the flag on for vps, the owner runs `kore app up <name> --environment vps` for an image already in the vps registry. The forward starts, the image is verified over it, and the command stops before any cluster change if verification fails. The outcome is recorded for `harness flag activate`.
- No live run exists yet, so the forward is unproven on `kore-vps`. This ADR changes no cluster object, so it needs no separate decision for the cluster.

## Refinement, 2026-11-28: the application-image copy transport

For application images copied into the vps registry, the transport is a pinned
`crane copy` run from `kore-agents` through the forward above. It moves each
signed digest through the registry's API and needs no node access. This settles
the push transport the Decision section left open, for application images only.
The owner decided this on 2026-11-20, in the answers to the parked questions on
[#1485](https://github.com/corekraft/kore/issues/1485#issuecomment-7054603903).
A release image keeps the path the Decision gives it: `withPublishSession` stays
refused for a managed environment, and no other transport is chosen here. The
rule and its scope are in [App delivery answers revise the bump judge, app flag activation and the copy transport](../../../decisions/0211-app-delivery-answers-revise-the-bump-judge-app-flag-activation-and-the-copy-transport.md).

## Refinement, 2026-12-09: the Mac runs the application-image copy for now

The Mac runs `kore images copy-app` through the forward above. For now, this
replaces the words "from `kore-agents`" in the refinement of 2026-11-28. The
tailnet policy does not let `kore-agents` reach `kore-vps`. A later copy from
`kore-agents` has no decision yet. The source is
[the advisor decision on the copy path](https://github.com/corekraft/kore/issues/3481#issuecomment-7530502512).
