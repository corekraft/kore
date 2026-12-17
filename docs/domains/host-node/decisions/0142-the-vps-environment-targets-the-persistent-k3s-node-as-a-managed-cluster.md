---
status: accepted
summary: The vps environment overlay points kore at the persistent single-node k3s on the rented VPS as a managed cluster, with an in-cluster registry on a pinned ClusterIP, the local domain kore.internal, an internal root CA that cert-manager creates inside the cluster under local's issuer names, and its own sops recipient to come, and every feature flag off, so the overlay validates and changes nothing in any cluster until a live run and harness flag activate.
date: 2026-11-20
last-verified: 2026-12-11
---

# ADR 0142: The vps environment targets the persistent k3s node as a managed cluster

> Refined by [vps v1 is every applicable flag proven live, one per run, from release locks](../../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md) (proposed): the flags stay off only until vps v1 activates each applicable flag from its own live run, and vps turns `platform-argocd-delivery` on as one of them.

> Refined by [A flag manifest declares each flag's kind, environments and prerequisites](../../evidence-activation/decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md) (proposed): the all-off assertion in the vps spec is replaced by a check against the flag manifest, and harness flags leave the vps overlay.

> Refined by [Host and k3s changes follow the same safety patterns and run in a maintenance window](0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md) (proposed): the k3s role installs the registry CA on the node, so the controller no longer receives an exported CA file.

> Refined by [The platform domain is a run-time value and the repository holds a placeholder](../../names-certificates/decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md#refinement-of-2026-12-09): the vps overlay declares the owner's bought domain, not `kore.internal`, so this decision's local-domain convention now holds only for the local overlay. `KORE_PLATFORM_DOMAIN` stays as an optional override, read only in `platformPlan()`.

> Refined by [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](../../names-certificates/decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md): behind the flag `acme-dns01`, cert-manager gets Let's Encrypt staging and production ClusterIssuers that solve DNS-01 through Cloudflare. The vps overlay turns that flag on, so "No ACME issuer is used" no longer holds there.

Refines [Keep provider specifics in environment overlays](../../../decisions/0012-environment-overlays-hold-provider-specifics.md), which keeps provider specifics in overlays, and builds on [The VPS host is converged by an Ansible playbook in the repository](0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md), which converges the host and its k3s.

## Context

[The VPS host is converged by an Ansible playbook in the repository](0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)'s Ansible role runs a single-node k3s on the rented VPS host, and
kore has no environment to target it. Kore created its k3d and managed
clusters through overlays, but this cluster is neither: Ansible installs and
owns it, and kore only deploys to it. Kore needs an overlay, so `kore validate`
and the platform charts can address it, without that overlay turning anything on.

The cluster's facts are: k3s v1.37.2+k3s1 on one node, SQLite datastore,
Traefik and servicelb disabled, the `local-path` storage class as default,
the k3s default service CIDR `10.43.0.0/16` (the kubernetes service's ClusterIP
and CoreDNS's sit in it, and the three services the cluster runs hold
`10.43.0.1`, `10.43.0.10` and `10.43.220.26`), eight threads and about 64 GiB
RAM shared with a 6-CPU, 40 GiB agents VM, and an API reachable only over the
tailnet. The repository is public, so no public address, tailnet address or
MagicDNS name beyond the bare host name `kore-vps` belongs in it. The owner has
not bought a domain, so no real domain belongs in it either.

## Decision

- **A managed overlay, not a k3d one.** `infra/environments/vps` has provider
  `managed`, cluster profile and driver `external` (kore does not create the
  cluster), containerd and Kubernetes `1.37.2`, matching `managed-example`.
  The context is `kore-vps`, the name the Ansible role writes.
- **Sized for kore, with room for the VM.** `cpus` 4 and `memoryMB` 20480
  (20 GiB) leave the agents VM its 40 GiB cap and the host the rest of the
  64 GiB. k3s already outranks the VM for CPU and IO ([The VPS host is converged by an Ansible playbook in the repository](0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)), so the
  declared share is what kore may plan for, not a reservation. `diskSize` is
  `300g`, the k3s data volume.
- **The local domain convention.** `platform.domain` is `kore.internal`
  with organization `platform`. The name resolves nowhere public, so nothing
  reaches the internet by it, and it is never a bought domain. The cluster is
  reached only over the tailnet, so the name is tailnet-only by design.
- **An in-cluster registry on a pinned ClusterIP, as local does.**
  `registry.address` is `10.43.0.50:5000`. An IP literal makes the `oci-registry`
  chart pin its Service to that ClusterIP and port ([The registry address is a per-environment platform variable](../../images/decisions/0031-registry-address-platform-variable.md)), and
  `cluster.serviceCidr` `10.43.0.0/16` contains it, so validation checks the
  address. `10.43.0.50` is outside the services the cluster runs. The registry's
  own serving certificate comes from its chart's self-signed CA ([Serve the internal registry over TLS and verify it everywhere](../../images/decisions/0058-registry-transport-tls.md)), so
  the registry needs no ACME and no public name.
- **An internal CA created inside the cluster, under local's names.**
  `issuer.name` is `kore-local-ca` and the gateway certificate's Secret is
  `kore-local-tls`, the names local uses. The names are defaults in the shared
  charts (the golden-path workload's ingress, the PostgreSQL API, Backstage,
  the platform-certificate and platform-config charts) and in the catalog's
  readiness checks, so a vps-only name would mean overriding every one of them
  for no gain; "local" in the name is history, not a statement that the CA is
  mkcert's. No ACME issuer is used.
- **The CA is made by cert-manager in the cluster, so its key never leaves it.**
  Local's CA is an mkcert root that `kore trust install` copies in from the
  developer's machine. Copying that root to the rented host would put its
  private key there, and `installLocalTrust` refuses a non-k3d provider for that
  reason. The `in-cluster-ca` flag, passed to every chart like the
  others, makes the `platform-certificate` chart (the `kore-local-tls` release) render a `SelfSigned` ClusterIssuer
  (`kore-local-selfsigned`), a CA Certificate `kore-local-ca` in the
  `cert-manager` namespace (`isCA`, ECDSA P-256, key rotation `Never`, ten
  years so the root outlives what it signs) whose Secret is
  `kore-local-ca-key-pair`, and the `kore-local-ca` ClusterIssuer that signs
  with it. The Secret name matches local's, so the readiness preflight and
  `loadLocalCa` read the public `tls.crt` the same way for both. The flag
  is off in every overlay, so nothing renders until a live run and
  `harness flag activate` turn it on for vps; local renders what it did and
  keeps one owner for its CA (`kore trust install`). `kore validate` refuses
  the flag on for a k3d environment, because two owners would fight over one
  ClusterIssuer. On vps the chart is the one owner, and `kore trust install`
  stays refused there. The repository holds no key and no
  certificate, and the controller needs only the public root.
- **The policy controller trusts the registry CA, as local does.** The overlay
  layers `values/policy-controller.yaml` beside the mirror values: the verifier
  reads signatures from the in-cluster registry over TLS and trusts only the
  `kore-registry-ca` bundle ([Serve the internal registry over TLS and verify it everywhere](../../images/decisions/0058-registry-transport-tls.md)). The webhook keeps no disruption budget,
  for the same single-node reason as local.
- **The release mirror, not upstream.** Like `managed-example`, the overlay
  pulls every approved image from the signed, digest-pinned mirror
  ([Managed platform images from the mirror](../../images/decisions/0044-managed-platform-images-from-the-mirror.md)), with the same keyless image trust over the release tags. No
  local signing key is declared, because a managed environment trusts only
  keyless signers ([Evidence for identity and policy enforcement](../../policy/decisions/0059-identity-policy-evidence.md)).
- **Its own sops recipient, separate from local's.** The environment's secrets
  are encrypted to a recipient the owner creates on the controller; the private
  key never enters the repository. `infra/environments/vps/secrets/README.md`
  holds the owner steps. The SOPS creation rule is not written yet: the local
  sops spec asserts that the whole `.sops.yaml` holds no placeholder string, so
  a placeholder rule for vps would break that guard. The rule waits for the
  public recipient the owner creates.
- **Every flag off.** All feature flags are listed and `false`. A flag turns on
  only through `harness flag activate` after a recorded live-run outcome
  ([Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)), so this change alters nothing that runs in the cluster.

## Consequences

- `mise run validate` checks `vps` in CI beside `local` and `managed-example`,
  so a broken overlay fails before merge.
- `kore trust install` refuses any non-k3d provider (`installLocalTrust`,
  "local CA trust is only valid for a local k3d environment") and still does:
  the owner decided (2026-11-20) that vps creates its CA in the cluster rather
  than copying one in. The `kore-local-ca` ClusterIssuer and its CA Secret appear
  in the vps cluster when the `kore-local-tls` release is installed. Until then
  the gateway and the platform's certificates wait, and the readiness check
  fails closed. Its remedy text for a non-local environment still reads
  "Create the ClusterIssuer and its CA Secret for this environment".
- The Argo CD AppProject that `platform-config-delivery` renders admits the
  `ClusterIssuer` kind and the `cert-manager` namespace only while
  `in-cluster-ca` is on: kore passes the chart `inClusterCa` then, as it passes
  `databaseRoutes` for its flag ([The PostgreSQL composition becomes a chart that takes database routes behind database-routes](../../data-services/decisions/0137-the-postgresql-composition-becomes-a-chart-that-takes-database-routes-behind-database-routes.md)). Its spec renders every argocd-owned
  release with every flag on, and the CA objects join that render. With the flag
  off, local's delivered project is byte-identical to what it was. `vps` keeps
  `platform-argocd-delivery` off, so Helm delivers its release.
- The CA is proven only by a live run. The flag is off, so nothing in any cluster
  changes until the owner runs `kore platform up --environment vps` on the
  controller with the flag on, sees `clusterissuer/kore-local-ca` Ready and
  `secret/kore-local-tls` issued, and records the outcome for
  `harness flag activate`.
- The node's containerd must trust the in-cluster registry's CA to pull from it.
  On k3d that trust is written at create (`k3d-registry-trust.ts`). On the vps
  host the Ansible role ([The VPS host is converged by an Ansible playbook in the repository](0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)) owns it, behind the `k3s-registry-trust` flag
  (off in every overlay; the role reads it from this overlay). With it on, the
  role reads the registry's public `ca.crt` (the `oci-registry` chart's CA, [Serve the internal registry over TLS and verify it everywhere](../../images/decisions/0058-registry-transport-tls.md),
  not `kore-local-ca`) from the TLS Secret `kore-registry/oci-registry-tls`
  with the controller's kubeconfig, and no one exports a file by hand ([Host and k3s changes follow the same safety patterns and run in a maintenance window](0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md)).
  It installs the CA at `/etc/rancher/k3s/registry-ca.crt`, writes a
  `registries.yaml` entry for `registry.address` (read from this overlay) with
  that `ca_file`, and restarts k3s only when one of them changed. The role reads
  only the `ca.crt` key and refuses a value holding a private key; with the flag
  off it changes nothing, and with it on and the Secret absent it skips and says
  the registry is not deployed yet, so the run succeeds.
- The overlay copies managed-example's mirror and manifest values, so the two
  overlays drift apart whenever the release mirror changes; the copies must
  be updated together until one shared source exists.
- No live proof exists for this environment yet. Turning a flag on for `vps`
  needs its own live run and activation, and any cluster change needs a
  separate decision.
