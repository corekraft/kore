---
status: active
summary: The capabilities Local environment offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: local-k3d-cluster,
      title: "The local platform runs on one pinned k3d cluster that kore local up converges",
      status: decided,
      flag: none,
      flag-reason: "The provider is an overlay value that “Run the local environment on k3d, not Minikube” changed in one step with no migration path; it changes the developer's machine only when the developer runs kore local up, so no flag guards it",
      products: [local-environment, images, catalog-engine],
      items: [2052],
      decided-by: [76],
      environments: {},
    },
    {
      id: local-shared-cluster-locks,
      title: "Worktrees that share one local cluster share its environment lock and the exclusive host lease",
      status: decided,
      flag: none,
      flag-reason: "“Worktrees sharing a cluster share its locks, tags and forward” gives the environment lock and the host lease no flag; its flagged parts, the image tag reuse and the registry tag pruning, are their own capabilities",
      products: [local-environment, factory],
      items: [],
      decided-by: [94],
      environments: {},
    },
    {
      id: local-gateway-node-port,
      title: "The k3d Gateway answers on the host's 443 through a node port behind the load balancer",
      status: proven,
      flag: platform-dns,
      products: [local-environment, name-serving, names-certificates],
      items: [],
      decided-by: [85],
      environments: { local: "idea 0051 outcome, live run on #1210" },
    },
    {
      id: local-nightly-clean-up-proof,
      title: "The nightly proof of a clean local up",
      status: decided,
      flag: none,
      flag-reason: "The nightly proof names no flag",
      products: [local-environment],
      items: [356, 363],
      decided-by: [93],
      environments: {},
    },
    {
      id: local-loopback-host-ports,
      title: "The ports of the local cluster answer only on the developer’s own machine",
      status: decided,
      flag: none,
      flag-reason: "The loopback host addresses name no flag",
      products: [local-environment],
      items: [],
      decided-by: [131],
      environments: {},
    },
    {
      id: local-stop-and-down,
      title: "A developer removes the local platform with kore local down and down --prune",
      status: decided,
      flag: none,
      flag-reason: "The down command names no flag",
      products: [local-environment],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: local-image-tag-reuse,
      title: "A local run reuses the published image of an app whose source is unchanged",
      status: decided,
      flag: local-image-reuse,
      products: [local-environment],
      items: [],
      decided-by: [94],
      environments: { local: "idea 0006 outcome, live run on #344" },
    },
    {
      id: local-registry-tag-pruning,
      title: "A local run deletes old image tags from the local registry",
      status: decided,
      flag: registry-tag-pruning,
      products: [local-environment],
      items: [],
      decided-by: [94],
      environments: {},
    },
  ]
---

# Local environment capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## local-k3d-cluster

`kore local up` converges the local environment on one k3d cluster,
`kore-local`, reached through the kube context `k3d-kore-local` and built from
the local overlay (`infra/environments/local/environment.yaml`, whose provider
is `k3d`). The cluster turns off k3s's bundled Traefik and ServiceLB, so Kore
owns the Gateway. The cluster hosts the local registry that Images owns, and
does not offer one of its own
([Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md#decision)). The ADR
has no migration path for existing local data: the operator deletes the old
Minikube profile once, by hand.

- **Decided by**
  [Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md#decision)
  (accepted): "Replace Minikube with k3d for the local environment."
- **Flag:** none. The provider is an overlay value that [Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md) changed in one
  step with no migration path. It changes the developer's machine only when the
  developer runs `kore local up`.
- **Products:** Local environment; Images, which publishes into the cluster and
  owns the registry it hosts; Catalog engine, which waits for the API server
  after k3d starts
  ([Restart readiness and transient kubectl retry](../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md#decision)).
- **Items:** #2052 (open, untriaged): a flag-on run leaves flag-off resources
  behind, and the next `kore local up` breaks on them.
- **Environments:** none activated; it has no flag.

## local-shared-cluster-locks

Worktrees that share one local cluster share its [environment lock](../shared-domain-terms-operator-portal-to-kore-cli.md#from-kore-cli) and the exclusive
host lease. The environment lock is a host file, `~/.kore/locks/<cluster>.lock`,
keyed by the cluster name, not a Lease in the cluster: a mutation waits for a
live holder, names the holder's pid, worktree and lock path, and is refused if
the wait runs out. `kore local up` and the live integration specs take
`~/.kore/locks/host-lease.lock` before their environment lock, and `session spawn`
refuses a new writer while the lease is held
([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).

- **Decided by**
  [Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)
  (accepted): "Cluster lock at a host path" and "Exclusive host lease".
- **Flag:** none. [Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md) gives the environment lock and the host lease no flag.
  Its flagged parts, the image tag reuse and the registry tag pruning, are not
  this capability (charter, Open questions).
- **Products:** Local environment; Factory delivery loop, whose
  `session spawn` refuses a writer while the lease is held.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## local-gateway-node-port

On the k3d cluster the platform Gateway answers through a node port behind the
load balancer. The host's 443 maps to the load balancer's port 30443, which
maps to the Gateway Service's node port. The overlay declares that mapping in
`k3d.ports`, gated by `platform-dns`. The Gateway Service that takes the node
port is rendered by Name serving's chart; this capability is the mapping the
local overlay declares. [The k3d Gateway answers through a node port behind the load balancer](decisions/0085-k3d-gateway-answers-through-a-node-port.md) also named a host 8443 mapping, which
[The kore.local listener and the 8443 mapping are removed](../names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision)
removed, so only the node port and the 443 mapping are this capability's.

- **Decided by**
  [The k3d Gateway answers through a node port behind the load balancer](decisions/0085-k3d-gateway-answers-through-a-node-port.md#decision)
  (accepted): "The local overlay sets `NodePort` on node port 30443". The host
  side is 443, the one loopback entry point of
  [Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md#decision);
  [The kore.local listener and the 8443 mapping are removed](../names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision)
  removed the 8443 listener that [The k3d Gateway answers through a node port behind the load balancer](decisions/0085-k3d-gateway-answers-through-a-node-port.md) used.
- **Flag:** `platform-dns`, the flag on the 443 mapping in the local overlay
  ([Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md#decision)).
- **Products:** Local environment; Name serving, whose Gateway the node port
  serves; Names and certificates, whose platform DNS the 443 mapping rides.
- **Items:** none open.
- **Environments:** local, on idea 0051's confirmed live run (#1210), the
  activation of `platform-dns` that this mapping rides.

## local-nightly-clean-up-proof

`nightly.yml` runs `tools/kore/scripts/nightly.sh` once a night on a hosted
Linux runner. The script creates a scratch overlay, purges any old profile,
runs `kore local up` and checks that a second `local up` converges, then runs
the `test:live:*` suites that `tools/kore/package.json` names, skipping the
measurement-only suites and running the destructive suites last, and purges
last, under bounded stage timeouts.

- **Decided by** [The nightly live proof runs on a hosted Linux runner under bounded timeouts](decisions/0093-the-nightly-live-proof-runs-on-a-hosted-linux-runner-under-bounded-timeouts.md)
  (proposed).
- **Flag:** none. No flag is named for it.
- **Products:** Local environment.
- **Items:** [The nightly runs on the free hosted Linux runner](https://github.com/corekraft/kore/issues/356) and [The nightly brings up a scratch environment with an ephemeral age key and generated secrets](https://github.com/corekraft/kore/issues/363), which the ADR names.
- **Environments:** none activated; it has no flag.

## local-loopback-host-ports

Each `k3d.ports` entry carries a `hostAddress` in 127.0.0.0/8, and the drift
check compares it.

- **Decided by** [k3d publishes host ports on the loopback address](decisions/0131-k3d-publishes-host-ports-on-the-loopback-address.md)
  (proposed).
- **Flag:** none. No flag is named for it.
- **Products:** Local environment.
- **Items:** none linked.
- **Environments:** none activated; it has no flag.

## local-stop-and-down

`kore local down` and `down --prune` are built commands.
[The k3d Gateway answers through a node port behind the load balancer](decisions/0085-k3d-gateway-answers-through-a-node-port.md) names `down` as composing the same domains as
`local up`, and [k3d publishes host ports on the loopback address](decisions/0131-k3d-publishes-host-ports-on-the-loopback-address.md)
names `down --prune` for recreating a cluster.

- **Decided by** no accepted ADR.
- **Flag:** none. No flag is named for them.
- **Products:** Local environment.
- **Items:** none linked.
- **Environments:** none activated; they have no flag.

## local-image-tag-reuse

When the source of an app is unchanged, a local run reuses the published image
instead of building it again. Its owner and code are open
([charter](CHARTER.md), Open questions).

- **Decided by** [Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)
  (accepted).
- **Flag:** `local-image-reuse`.
- **Products:** Local environment.
- **Items:** none linked.
- **Environments:** local, on [Reuse the signed local image on a rerun of kore local up](../../ideas/0006-reuse-the-signed-local-image-on-a-rerun-of-kore-local-up.md)'s confirmed live run ([A rerun of kore local up rebuilds the reference image with a new digest and upgrades its release](https://github.com/corekraft/kore/issues/344)), the activation of local-image-reuse.

## local-registry-tag-pruning

`kore local up` deletes old per-run image tags from the local registry, under
the host lease. Its owner and code are open
([charter](CHARTER.md), Open questions).

- **Decided by** [Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)
  (accepted).
- **Flag:** `registry-tag-pruning`.
- **Products:** Local environment.
- **Items:** none linked.
- **Environments:** none activated.
