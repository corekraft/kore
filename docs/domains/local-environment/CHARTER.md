---
status: active
summary: Local environment brings the whole platform up on one developer's machine as one pinned k3d cluster, which kore local up converges, resumes and shares between worktrees under host locks; it is dormant, with no lane until the owner ranks it or one of its items.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/local-environment/**",
    "tools/kore/src/local/**",
    "tools/kore/src/cluster/cluster*",
    "tools/kore/src/cluster/k3d-*",
    "tools/kore/src/runtime/host-*",
    "tools/kore/src/config/k3d-errors*",
    "tools/kore/src/cli/commands-local*",
    "tools/kore/integration/local.spec.ts",
    "infra/environments/local/environment.yaml",
    "infra/environments/local/secrets/**",
    "infra/environments/local/values/grafana.yaml",
    "infra/environments/local/values/loki.yaml",
    "infra/environments/local/values/otel-agent.yaml",
    "infra/environments/local/values/otel-collector.yaml",
    "infra/environments/local/values/platform-config.yaml",
    "infra/environments/local/values/platform-storage.yaml",
    "infra/environments/local/values/prometheus.yaml",
    "infra/environments/local/values/tempo.yaml",
  ]
---

# Local environment

A developer brings the whole platform up on one machine with `kore local up`,
resumes it, shares one cluster across worktrees and tears it down. The local
environment is one pinned k3d cluster, `kore-local`, built from the local
overlay. Its work is to converge that cluster from a fresh or an existing
profile, to keep concurrent worktrees from mutating it at once, and to publish
the one Gateway port the platform reaches through.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

This domain is dormant. It has accepted ADRs but no lane: the owner has not
ranked it or one of its items, so its one open item, #2052, waits like any
unranked item ([Dormant domains](../dormant-domains.md)).

## What it offers

Each line below is decided by an accepted ADR and names its capability id in
[CAPABILITIES.md](CAPABILITIES.md).

- **A pinned k3d cluster that `kore local up` converges** (`local-k3d-cluster`).
  The overlay names the provider `k3d`, the cluster `kore-local` and the kube
  context `k3d-kore-local`. Kore owns the Gateway, not k3s's bundled Traefik
  or ServiceLB. The cluster hosts the local registry that Images owns, and
  does not offer one of its own
  ([ADR 0076](decisions/0076-k3d-replaces-minikube.md#decision); the
  registry is Images', see Next to other domains).
- **Worktrees that share a cluster share its locks**
  (`local-shared-cluster-locks`). The [environment lock](../shared-domain-terms-operator-portal-to-kore-cli.md#from-kore-cli) is a host file, not a Lease
  in the cluster; the exclusive host lease is taken before it, and `session
spawn` refuses a writer while it is held
  ([ADR 0094](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
- **The Gateway answers on the host's 443 through a node port**
  (`local-gateway-node-port`). The overlay maps host 443 to the load balancer's
  port, which reaches the Gateway's node port; the mapping rides `platform-dns`
  ([ADR 0085](decisions/0085-k3d-gateway-answers-through-a-node-port.md#decision)).

Not yet a capability, so not offered as one: the nightly proof of a clean local
up, which is proposed in
[ADR 0093](decisions/0093-the-nightly-live-proof-runs-on-a-hosted-linux-runner-under-bounded-timeouts.md),
and the loopback address for each host port, which is proposed in
[ADR 0131](decisions/0131-k3d-publishes-host-ports-on-the-loopback-address.md).
Two more are not decided by any accepted ADR: the `stop` and `down` commands,
and the image tag reuse and registry tag pruning that ADR 0094 also decides
(see Open questions).

## What it does not offer

- **Minikube as a local provider.** The local environment does not run on
  Minikube: [ADR 0076](decisions/0076-k3d-replaces-minikube.md#decision)
  replaces it with k3d.
- **Migrating existing Minikube data.** ADR 0076 has no migration path for
  existing local data; the operator deletes the old Minikube profile once, by
  hand.
- **An environment lock held in the cluster.** A Lease was rejected: it cannot guard
  `up` on a missing or stopped cluster, and it needs a working API server
  ([ADR 0094](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
- **The `kore.local` listener and the 8443 mapping.** They are removed
  ([ADR 0176](../names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision));
  the platform's one host entry point is 443.
- **A local run counting above `built`.** A capability's rung never rises above
  `built` from local evidence
  ([ADR 0188](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md#decision),
  as the capability status command reads it). A local run may clear a flag for
  another environment only through the release gate.
- **A local build altering the release lock.** Local builds never alter the
  release lock ([Platform principles](../../principles/platform/README.md), Deploy often from one trusted
  release).
- **A cluster reachable from other machines.** The local environment does not
  offer one today; it would come as a filed capability request against the
  domain that owns the host it runs on.

## Next to other domains

- **Images** owns the registry, the local one included; local signing and
  publishing into k3d, by digest (ADRs 0015, 0083, 0084, 0087, and 0145 for
  reaching the local registry by name); the local image modules in
  `tools/kore/src/images/`; and the image-policy values. This domain calls them
  and owns none.
- **Names and certificates** owns `kore.internal`, the platform DNS, the local
  CA, `kore trust install` and `kore dns install` (ADRs 0013, 0132, 0135, 0175).
  This domain's `host-resolver.ts` calls that domain's resolver; the 443 mapping
  rides its `platform-dns` flag.
- **Name serving** owns the Gateways, their listeners and the Gateway Service
  chart that takes the node port. On k3d the node-port mapping in the local
  overlay is this domain's, as Name serving's charter records.
- **Host and node** owns the vps host, its port table and its network role. The
  host ports of the k3d cluster are this domain's.
- **Kore CLI** owns the command table, output, context, the runner and
  doctor's diagnostics. The `kore local` command module is this domain's, as
  the trust and secrets commands' module is in Names and certificates' and
  Secrets' charters. The rules behind doctor's k3d checks are this domain's;
  doctor reports them read-only.
- **Catalog engine** owns the readiness engine and the wait for the API server
  after k3d starts (ADR 0065). It is dormant too.
- **Factory delivery loop** owns `session spawn`, which refuses a new writer
  while the host lease is held (ADR 0094).
- **Evidence and activation** owns what a local run clears for another
  environment (ADR 0188) and the flag records.
- **Secrets** owns what `kore secrets sync` does. This domain holds the local
  SOPS documents in `infra/environments/local/secrets/`, which Secrets' charter
  leaves to the lanes.
- **Mesh and network security** owns the local `istio-cni` values.
- **Platform releases** owns the main chart lock that feeds a local proof
  (ADR 0138), not its counting toward activation.
- **The platform owner** holds the root files, `.sops.yaml` and the context map.

## Invariants

- **The local environment is one k3d cluster.** Minikube is not its provider
  ([ADR 0076](decisions/0076-k3d-replaces-minikube.md#decision)).
- **One environment lock per cluster, a host file.** Mutations wait for a live
  holder, then are refused naming it; the lock is never a Lease in the cluster
  ([ADR 0094](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision);
  [AGENTS.md](../../principles/safety/README.md), Idempotent and resumable: mutations
  are serialized per environment).
- **The host lease comes before the environment lock.** `kore local up` and the
  live integration specs take it first, and `session spawn` refuses a new
  writer while it is held
  ([ADR 0094](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
- **Every mutation names its environment and its context.** The local context
  is `k3d-kore-local`, named in the overlay, never the current one
  ([Safety principles](../../principles/safety/README.md), Read-only by default, explicit to
  mutate).
- **The overlay is checked before a cluster is touched.** Schema-check the
  overlay before any cluster command
  ([Safety principles](../../principles/safety/README.md), Validate before touching a cluster).
- **`kore local up` reruns safely from a fresh or an existing profile.** A
  partial run resumes; a rerun converges again
  ([Safety principles](../../principles/safety/README.md), Idempotent and resumable;
  [AGENTS.md](../../principles/platform/README.md), It just works).
- **Local builds never alter the release lock.** The local environment uses
  what Images publishes by signed digest, never by tag
  ([Platform principles](../../principles/platform/README.md), Deploy often from one trusted release).
- **Local evidence never counts above `built`.** A capability's rung reads only
  vps evidence above built
  ([ADR 0188](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md#decision);
  [ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
  Refinements of 2026-11-29).
- **The Gateway's host entry point is 443, through the overlay's declared
  mapping.** The mapping names the node port
  ([ADR 0085](decisions/0085-k3d-gateway-answers-through-a-node-port.md#decision);
  [ADR 0176](../names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision)).
- **Local secrets are never plaintext on disk or in git.** The local SOPS
  documents are encrypted at rest
  ([Platform principles](../../principles/platform/README.md), Secrets never touch disk or git in
  plaintext).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. They
start from the context map's Code line for this domain, and each one is listed
by name where a merged charter claims a file beside it, so no two charters
overlap.

- `tools/kore/src/local/`: the local lifecycle (`local*`, `index*`) and
  `host-resolver*`, which calls Names and certificates' resolver.
- `tools/kore/src/cluster/`: the k3d cluster's lifecycle, ports, drift, listing
  and probe (`k3d-*`), and the `cluster*` modules the context map gives this
  domain. The backup, export, restore and retained modules stay with Data
  protection; `readiness.ts` stays with the catalog engine.
- `tools/kore/src/runtime/host-*`: the host lease and the host locks (ADR 0094).
- `tools/kore/src/config/k3d-errors*`: the k3d errors the local lifecycle names.
- `tools/kore/src/cli/commands-local*`: the `kore local` command module, which
  also holds the trust and secrets commands' module, as their charters record.
- `tools/kore/integration/local.spec.ts`: the local lifecycle's integration
  spec, which runs real units together with no cluster.
- `infra/environments/local/`: `environment.yaml`, the `secrets/` folder of SOPS
  documents, and the component values listed in the front matter. The values
  for external-dns, platform-dns, istio-cni and image-policy are not claimed
  here (below).
- Not claimed:
  - `tools/kore/src/images/`: the local image modules and the k3d registry
    trust, as the context map's Code line says (Images).
  - `tools/kore/src/cli/local-chart-lock*`: the local chart lock, which ADR 0138
    classifies to Platform releases.
  - `tools/kore/src/security/local-ca-trust*`, `platform-cluster-resolution*`
    and `tools/kore/integration/local-platform-names.spec.ts`: Names and
    certificates.
  - `tools/kore/src/cluster/readiness.ts`: the catalog engine's;
    `backup-*`, `export*`, `restore*` and `retained*` in `cluster/`: Data
    protection and recovery's.
  - `tools/kore/src/diagnostics/**`: the Kore CLI's doctor.
  - `infra/environments/local/values/external-dns.yaml` and `platform-dns.yaml`:
    Names and certificates'; `istio-cni.yaml`: Mesh and network security's;
    `image-policy.yaml`: Images', as the image-policy chart's rules are.
  - `infra/environments/local/values/policy-controller.yaml`: image admission,
    which the context map gives to Images. The file verifies image signatures
    from the in-cluster registry, so this charter leaves it unclaimed.

## Capability requests

Local environment files no capability request today.

It uses four domains' decided capabilities, and the context map's Who asks
whom row names them: Images for local signing and the local registry
(ADR 0015), Names and certificates for platform DNS and the local CA (ADR 0132),
the Kore CLI for the command table `kore local` runs in, and the catalog engine
for the wait after k3d starts (ADR 0065). Each is decided by an accepted ADR,
and each use is listed above. None needs a request now.

## Open questions

- **Who owns the image tag reuse and the registry tag pruning.** ADR 0094
  decides both and is classified here. Their flags, `local-image-reuse` and
  `registry-tag-pruning`, apply to local. Their code is Images': the local image
  modules in `tools/kore/src/images/` and the registry chart's delete flag. This
  charter neither claims that code nor lists the two as capabilities. Moving
  either one changes a resource owner, so it goes to the owner as a brief under
  [ADR 0191](../../decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md).
- **Values with no merged owner.** The grafana, loki, otel-agent, otel-collector,
  prometheus and tempo values are observability values that the dormant
  Telemetry domain would own by component; platform-config values belong to
  the dormant Operator portal; platform-storage has no merged owner. This
  charter claims them under the context map's `infra/environments/local/**`
  line until each owner's charter merges and carves its file out. The
  policy-controller values are not in that list: the context map gives image
  admission to Images, so they stay unclaimed (Not claimed, above).
- **"Node port" is also a Host and node term.** Here it is the k3d node port
  behind the load balancer; there it is a port the vps host publishes on the
  tailnet. The pair belongs in the context map's list of terms with two
  meanings, which the platform owns. This charter does not edit it.
- **The context map's evidence line** for this domain omits ADR 0093, which
  `classification.yaml` homes here. The platform corrects the map.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[ADR 0060](decisions/0060-tunnel-recovery-on-demand.md), superseded by
ADR 0076 and decides nothing now;
[ADR 0076](decisions/0076-k3d-replaces-minikube.md),
[ADR 0085](decisions/0085-k3d-gateway-answers-through-a-node-port.md)
and
[ADR 0094](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)
(`accepted`); and
[ADR 0093](decisions/0093-the-nightly-live-proof-runs-on-a-hosted-linux-runner-under-bounded-timeouts.md)
and
[ADR 0131](decisions/0131-k3d-publishes-host-ports-on-the-loopback-address.md)
(`proposed`). They move into `decisions/` here with #2437. It also leans on
ADRs that other domains decide: ADR 0013, ADR 0015, ADR 0065, ADR 0132,
ADR 0135, ADR 0175, ADR 0176, ADR 0188, and the platform-wide ADR 0077 on live
proof gating activation.
