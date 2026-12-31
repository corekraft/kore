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
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

This domain is dormant. It has accepted ADRs but no lane: the owner has not
ranked it or one of its items, so its one open item, #2052, waits like any
unranked item ([Dormant domains](../dormant-domains.md)).

## What it offers

Each line below names its capability id in [CAPABILITIES.md](CAPABILITIES.md);
the paragraph after them names items with no entry there, whose ADR is proposed
or absent.

- **A pinned k3d cluster that `kore local up` converges** (`local-k3d-cluster`).
  The overlay names the provider `k3d`, the cluster `kore-local` and the kube
  context `k3d-kore-local`. Kore owns the Gateway, not k3s's bundled Traefik
  or ServiceLB. The cluster hosts the local registry that Images owns, and
  does not offer one of its own
  ([Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md#decision); the
  registry is Images', see Next to other domains).
- **Worktrees that share a cluster share its locks**
  (`local-shared-cluster-locks`). The [environment lock](../shared-domain-terms-operator-portal-to-kore-cli.md#from-kore-cli) is a host file, not a Lease
  in the cluster; the exclusive host lease is taken before it, and `session
spawn` refuses a writer while it is held
  ([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
- **The Gateway answers on the host's 443 through a node port**
  (`local-gateway-node-port`). The overlay maps host 443 to the load balancer's
  port, which reaches the Gateway's node port; the mapping rides `platform-dns`
  ([The k3d Gateway answers through a node port behind the load balancer](decisions/0085-k3d-gateway-answers-through-a-node-port.md#decision)).
- **A local run reuses the published image of an app whose source is unchanged**
  (`local-image-tag-reuse`). When the source of an app is unchanged, a local run
  reuses the published image instead of building it again. Its owner is open;
  its code is Images' (see Open questions), decided by
  [Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision).
- **A local run deletes old image tags from the local registry**
  (`local-registry-tag-pruning`). `kore local up` deletes old per-run image
  tags from the local registry, under the host lease. Its owner is open; its
  code is Images' (see Open questions), decided by
  [Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision).

Three items below have no entry in [CAPABILITIES.md](CAPABILITIES.md). Two of
them have proposed ADRs only: the nightly proof of a clean local up, proposed in
[The nightly live proof runs on a hosted Linux runner under bounded timeouts](decisions/0093-the-nightly-live-proof-runs-on-a-hosted-linux-runner-under-bounded-timeouts.md),
and the loopback address for each host port, proposed in
[k3d publishes host ports on the loopback address](decisions/0131-k3d-publishes-host-ports-on-the-loopback-address.md).
The `down` command has no accepted ADR.

## What it does not offer

- **Minikube as a local provider.** The local environment does not run on
  Minikube: [Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md#decision)
  replaces it with k3d.
- **Migrating existing Minikube data.** [Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md) has no migration path for
  existing local data; the operator deletes the old Minikube profile once, by
  hand.
- **An environment lock held in the cluster.** A Lease was rejected: it cannot guard
  `up` on a missing or stopped cluster, and it needs a working API server
  ([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
- **The `kore.local` listener and the 8443 mapping.** They are removed
  ([The kore.local listener and the 8443 mapping are removed](../names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision));
  the platform's one host entry point is 443.
- **A local run counting above `built`.** A capability's rung never rises above
  `built` from local evidence
  ([Local proof clears a flag for every non-local environment](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md#decision),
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
  publishing into k3d, by digest ([Deliver locally signed images by digest into the local cluster](../images/decisions/0015-local-signed-image-delivery.md), [Publish to the registry on k3d through the node's containerd client](../images/decisions/0083-k3d-publishes-through-the-node-containerd-client.md), [Trust the registry CA on k3d through a mounted CA directory](../images/decisions/0084-k3d-registry-trust-through-a-mounted-ca-directory.md), [Cosign reads the pinned kubeconfig from a file descriptor](../images/decisions/0087-cosign-reads-the-pinned-kubeconfig-from-a-file-descriptor.md), and [The local registry is reached by name, and its port-forward is retired](../images/decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md) for
  reaching the local registry by name); the local image modules in
  `tools/kore/src/images/`; and the image-policy values. This domain calls them
  and owns none.
- **Names and certificates** owns `kore.internal`, the platform DNS, the local
  CA, `kore trust install` and `kore dns install` ([Issue the local TLS certificate before installing the Gateway](../names-certificates/decisions/0013-local-tls-before-gateway.md), [Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md), [Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](../names-certificates/decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md), [The local domain is kore.internal and kore.local stays a deprecated alias](../names-certificates/decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md)).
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
  after k3d starts ([Restart readiness and transient kubectl retry](../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md)). It is dormant too.
- **Factory delivery loop** owns `session spawn`, which refuses a new writer
  while the host lease is held ([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)).
- **Evidence and activation** owns what a local run clears for another
  environment ([Local proof clears a flag for every non-local environment](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)) and the flag records.
- **Secrets** owns what `kore secrets sync` does. This domain holds the local
  SOPS documents in `infra/environments/local/secrets/`, which Secrets' charter
  leaves to the lanes.
- **Mesh and network security** owns the local `istio-cni` values.
- **Platform releases** owns the main chart lock that feeds a local proof
  ([Publish signed configuration charts from main for local proofs](../platform-releases/decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)), not its counting toward activation.
- **The platform owner** holds the root files, `.sops.yaml` and the context map.

## Invariants

- **The local environment is one k3d cluster.** Minikube is not its provider
  ([Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md#decision)).
- **One environment lock per cluster, a host file.** Mutations wait for a live
  holder, then are refused naming it; the lock is never a Lease in the cluster
  ([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
- **The host lease comes before the environment lock.** `kore local up` and the
  live integration specs take it first, and `session spawn` refuses a new
  writer while it is held
  ([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
- **Every mutation names its environment and its context.** The local context
  is `k3d-kore-local`, named in the overlay, never the current one.
- **The overlay is checked before a cluster is touched.** Schema-check the
  overlay before any cluster command.
- **`kore local up` reruns safely from a fresh or an existing profile.** A
  partial run resumes; a rerun converges again
  ([Safety principles](../../principles/safety/README.md), Every operation is safe to retry;
  [AGENTS.md](../../principles/platform/README.md), It just works).
- **Local builds never alter the release lock.** The local environment uses
  what Images publishes by signed digest, never by tag
  ([Platform principles](../../principles/platform/README.md), Deploy often from one trusted release).
- **Local evidence never counts above `built`.** A capability's rung reads only
  vps evidence above built
  ([Local proof clears a flag for every non-local environment](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md#decision);
  [Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
  Refinements of 2026-11-29).
- **The Gateway's host entry point is 443, through the overlay's declared
  mapping.** The mapping names the node port
  ([The k3d Gateway answers through a node port behind the load balancer](decisions/0085-k3d-gateway-answers-through-a-node-port.md#decision);
  [The kore.local listener and the 8443 mapping are removed](../names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision)).
- **Local secrets are never plaintext on disk or in git.** The local SOPS
  documents are encrypted at rest
  ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store).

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
- `tools/kore/src/runtime/host-*`: the host lease and the host locks ([Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)).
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
  - `tools/kore/src/cli/local-chart-lock*`: the local chart lock, which [Publish signed configuration charts from main for local proofs](../platform-releases/decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)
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
([Deliver locally signed images by digest into the local cluster](../images/decisions/0015-local-signed-image-delivery.md)), Names and certificates for platform DNS and the local CA ([Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)),
the Kore CLI for the command table `kore local` runs in, and the catalog engine
for the wait after k3d starts ([Restart readiness and transient kubectl retry](../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md)). Each is decided by an accepted ADR,
and each use is listed above. None needs a request now.

## Open questions

- **Who owns the image tag reuse and the registry tag pruning.** [Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)
  decides both and is classified here. Their flags, `local-image-reuse` and
  `registry-tag-pruning`, apply to local. Their code is Images': the local image
  modules in `tools/kore/src/images/` and the registry chart's delete flag. This
  charter lists both in [CAPABILITIES.md](CAPABILITIES.md) and does not take
  their code or their owner; it names Images for their code. Moving
  either one changes a resource owner, so it goes to the owner as a brief under
  [Product scope and architecture reach the owner as researched, challenged briefs](../../decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md).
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
- **The context map's evidence line** for this domain omits [The nightly live proof runs on a hosted Linux runner under bounded timeouts](decisions/0093-the-nightly-live-proof-runs-on-a-hosted-linux-runner-under-bounded-timeouts.md), which
  `classification.yaml` homes here. The platform corrects the map.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Recover the local tunnel on demand, not with a supervisor](decisions/0060-tunnel-recovery-on-demand.md), superseded by
[Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md) and decides nothing now;
[Run the local environment on k3d, not Minikube](decisions/0076-k3d-replaces-minikube.md),
[The k3d Gateway answers through a node port behind the load balancer](decisions/0085-k3d-gateway-answers-through-a-node-port.md)
and
[Worktrees sharing a cluster share its locks, tags and forward](decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)
(`accepted`); and
[The nightly live proof runs on a hosted Linux runner under bounded timeouts](decisions/0093-the-nightly-live-proof-runs-on-a-hosted-linux-runner-under-bounded-timeouts.md)
and
[k3d publishes host ports on the loopback address](decisions/0131-k3d-publishes-host-ports-on-the-loopback-address.md)
(`proposed`). They move into `decisions/` here with #2437. It also leans on
ADRs that other domains decide: [Issue the local TLS certificate before installing the Gateway](../names-certificates/decisions/0013-local-tls-before-gateway.md), [Deliver locally signed images by digest into the local cluster](../images/decisions/0015-local-signed-image-delivery.md), [Restart readiness and transient kubectl retry](../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md), [Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md),
[Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](../names-certificates/decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md), [The local domain is kore.internal and kore.local stays a deprecated alias](../names-certificates/decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md), [The kore.local listener and the 8443 mapping are removed](../names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md), [Local proof clears a flag for every non-local environment](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md), and the platform-wide [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md) on live
proof gating activation.
