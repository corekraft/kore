---
status: active
summary: Secrets delivers secret values to workloads without plaintext on disk, in git or in output. It runs the External Secrets contract behind the platform-secrets store, the local SOPS-with-age source, the plaintext audit, the one-owner token source and rotation that rolls its consumers; the vps OpenBao capabilities are decided by the accepted decisions "Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg", "The OpenBao static seal key is a recorded exception to no plaintext on disk" and "a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on".
last-verified: 2026-12-17
owns:
  [
    "docs/domains/secrets/**",
    "apps/secrets-api/**",
    "infra/environments/*/values/external-secrets.yaml",
    "infra/environments/*/values/openbao.yaml",
    "infra/environments/*/values/mirror/external-secrets.yaml",
    "infra/environments/*/values/mirror/openbao.yaml",
    "infra/environments/vps/secrets/README.md",
    "infra/tofu/stacks/credential-provider/**",
    "infra/tofu/stacks/openbao-vault/**",
    "infra/tofu/stacks/secrets-api/**",
    "infra/policies/gatekeeper/templates/koresecrets.yaml",
    "infra/policies/gatekeeper/constraints/koresecrets.yaml",
    "infra/policies/gatekeeper/tests/secrets.yaml",
    "infra/policies/gatekeeper/tests/objects/sec-*.yaml",
    "tools/kore/src/security/index*",
    "tools/kore/src/security/secrets*",
    "tools/kore/src/security/security-support.ts",
    "tools/kore/src/cli/commands-secrets*",
    "tools/kore/src/platform/readiness-openbao*",
    "tools/kore/src/platform/suborg-openbao*",
    "tools/kore/src/platform/preflight-sops*",
    "tools/kore/src/platform/external-dns-token*",
    "tools/kore/src/config/dynamic-ddl-credential-args*",
    "tools/kore/src/platform/reconcile-token-version.spec.ts",
    "tools/kore/integration/app-secret-version.spec.ts",
    "tools/kore/integration/app/app-secret-version.spec.ts",
    "tools/kore/integration/sops-config.spec.ts",
    "tools/kore/integration/config/openbao-flag.spec.ts",
    "tools/kore/integration/config/suborg-secret-store-flag.spec.ts",
    "tools/kore/integration/config/vps-openbao-seal.spec.ts",
    "tools/kore/integration/diagnostics/credential-provider-stack.spec.ts",
    "tools/kore/integration/diagnostics/credential-provider-stack-support.ts",
    "tools/kore/integration/diagnostics/credential-provider-stack-clean.spec.ts",
    "tools/kore/integration/platform/openbao-render-upstream.spec.ts",
    "tools/kore/integration/platform/secret-materialization.spec.ts",
    "tools/kore/integration/platform/suborg-secret-store-render.spec.ts",
    "tools/kore/integration/diagnostics/openbao-vault-stack*",
    "tools/*/integration/contracts/secrets/**",
  ]
---

# Secrets

Applications need secret values in every environment, and plaintext in the
repository, in Helm values or in logs would leak them
([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#context)).
Secrets is the domain that delivers those values to workloads. It keeps them
encrypted at rest and streams plaintext through stdin only. A workload sees
only a Secret reference, whatever store holds the value. Every other domain
that holds a secret of its own follows this domain's rules.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

Decided by accepted ADRs and working in local, each with its capability id:

- **Delivery through External Secrets** (`external-secrets-delivery`). An
  application's chart creates an `ExternalSecret` that names the platform
  store, `platform-secrets`, and External Secrets Operator materialises the
  Secret the workload reads. The application never learns the backend
  ([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#decision)).
- **The local SOPS source** (`local-sops-source`). Local secrets are committed
  SOPS-encrypted to age recipients. `kore secrets sync`, run by
  `kore local up`, decrypts each document with `sops` and streams it into the
  protected source namespace `kore-secret-source` on `kubectl`'s stdin ([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md)).
- **The plaintext audit** (`plaintext-secret-audit`). `KoreSecrets` flags a
  literal value in a credential-named environment variable and an Opaque
  Secret no `ExternalSecret` owns, in `dryrun`
  ([Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md#decision)).
- **One owner for the token source** (`token-source-one-owner`). The reference
  API token source is created once and never overwritten by another checkout;
  only `kore secrets sync --rotate --yes` replaces it
  ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)).
- **Rotation that rolls its consumers** (`rotation-rolls-consumers`). A
  rotation records a marker that `kore app up` turns into a pod-template
  annotation, and the pods roll only after their Secret holds the new value
  ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)).
- **The DNS token's rotation reaches external-dns**
  (`dns-token-rotation-rolls-external-dns`). A changed Cloudflare token
  document rolls the external-dns pod through the same kind of marker, behind
  `external-dns` ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md), #1998).

The vps OpenBao capabilities are decided by three accepted ADRs, which the
owner accepted on 2026-11-30:
[Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md),
[The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)
and
[a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md).
A fourth accepted decision, [The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md), decided on 2026-12-17, decides the root key seal capability, which is decided and not yet built.
A capability enters `CAPABILITIES.md` only once it is decided ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). Much of it is built behind `openbao` and
`suborg-secret-store`, which are off everywhere, and
[CAPABILITIES.md](CAPABILITIES.md#not-yet-a-capability) lists each with its
items.

- **OpenBao on vps.** OpenBao pinned, standalone with Raft storage, its
  injector and CSI sub-charts off so External Secrets stays the only path
  from a secret to a pod, and an audit device on ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), #1592).
- **The static seal.** OpenBao unseals itself after the weekly reboot from a
  static seal key, a root-only file on the root filesystem ([The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md), #1591).
  The recovery shares and the key's off-box copy are the owner's.
- **The root key seal.** The root key has a cloud copy in Cloudflare KV and a
  keychain copy, and a read-only KV token is the recorded exception in place of
  the static seal key ([The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md)).
  This capability is decided and not yet built. The boot step that reads the
  root key from KV into a memory-only file is not built ([Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621)). [The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)
  holds until that boot step is live.
- **A store per suborg.** Each suborg's store reads only its own source,
  today the namespace `kore-suborg-<name>`, later its OpenBao path ([a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md),
  #1555; #1594 and #1595 for the switch).
- **Secrets per service, entry and rotation.** Secret names in a service's
  spec, one path per service with an audit guard (#1599), a value entered
  through stdin only (#1601), and a dynamic migration credential (#1605).
- **Roles for neighbours.** An OpenBao role that only reads the Raft snapshot,
  for Data protection and recovery's snapshot job (#2569).
- **The application repository scan.** A plaintext scan of an application
  repository as a deterministic eval (#2589).

## What it does not offer

- **Reading a secret value back.** Not offered: no command prints, logs or
  returns a plaintext value
  ([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#decision),
  plaintext values are never printed;
  [Secrets live only in the secrets store](../../principles/platform/secrets-live-in-the-store.md)).
- **A cloud provider's secret manager.** Not offered today; it would come as a
  filed capability request. [Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md) says managed environments replace the
  store's implementation with a provider secret manager, and none is wired:
  `managed-example` renders the same `kubernetes`-provider store as local,
  reading its own source namespace.
- **Scheduled rotation.** Not offered today; it would come as a filed
  capability request. Rotation is explicit, `kore secrets sync --rotate --yes`
  ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)).
- **Dynamic runtime credentials.** Not offered today; they would come as a
  filed capability request. [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) keeps the runtime (DML) role static until
  a workload mounts credentials as files or restarts on rotation, and plans
  dynamic credentials for the migration role only (#1605).
- **Isolation between sibling services in one suborg.** Not offered today; it
  would come as a filed capability request. Siblings share a namespace, so the
  per-service path rule is an audit guard, not a boundary ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), [a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md)).
- **A hardware-backed seal.** Not offered today; it would come as a filed
  capability request once the host is known to have a TPM. [The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) names it
  as a later expand-contract change to the seal.

## Next to other domains

- **Suborg tenancy** owns the Organization and Service compositions in
  `infra/charts/platform-apis/`, which compose each suborg's store and source
  namespace (`compose-suborg-secret-store`), and the RBAC that lets Crossplane
  manage them (`secret-store-rbac.yaml`). It also owns the suborg name rules,
  the 51-character cap among them. Secrets owns only the store's contract:
  the store's name, the namespace it serves and the source it reads ([a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md)).
  Suborg tenancy asks this domain for the per-suborg store (context
  map, Who asks whom, [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)).
- **Operator portal and GitOps** owns the `platform-config` chart, which
  renders `platform-secrets` (`templates/secret-store.yaml`), and the
  `portal-secrets*` modules (context map). Secrets owns the store's contract,
  not the template.
- **Host and node** owns the vps host and its Ansible roles ([The VPS host is converged by an Ansible playbook in the repository](../host-node/decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)),
  including the `openbao` role that places the static seal key. Secrets owns
  the key's rule ([The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)) and files requests against Host and node for the
  role (context map, Who asks whom).
- **Database change safety** owns the DDL and DML role split
  (`database-role-split`) and the migration that connects as the DDL role. The
  dynamic DDL credential (#1605) is this domain's, and it changes nothing in
  the role split while its flag is off.
- **Data protection and recovery** owns the OpenBao snapshot job, its
  encryption and its target (#1659, #1660), and its own write-only backup
  credential step (`security/backup-credentials*`). It asks this domain for a
  snapshot-only role (#2569). The seal key and the recovery shares are custody
  items, never backup data.
- **Signals and alerts** owns its SMTP secret step (`security/smtp-secret*`,
  `kore secrets smtp`), which follows this domain's stdin rule.
- **Names and certificates** owns the Cloudflare token consumers, external-dns
  and acme-dns01, and their token step (`security/cloudflare-token*`,
  `platform/acme-dns01-token*`, `kore secrets tokens`, [cert-manager solves DNS-01 through Cloudflare and issues per-suborg wildcards behind acme-dns01](../names-certificates/decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md), [external-dns publishes route records for the external Gateway behind external-dns](../names-certificates/decisions/0162-external-dns-publishes-route-records-for-the-external-gateway-behind-external-dns.md) and [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](../names-certificates/decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md)).
  This domain owns the rotation marker that rolls external-dns
  (`platform/external-dns-token*`, #1998).
- **The app products** (Golden-path app kit and App release pipeline) hold the
  workload chart that carries the rotation marker and the `app` code domain
  that passes `secretVersion`; neither is claimed by a merged charter yet. This
  domain owns the marker's source and its specs.
- **Images** owns the registry credentials and their rotation ([Rotate the registry credentials with an ordered, resumable command](../images/decisions/0055-registry-credential-rotation.md)) and
  the signing keys. `KoreSecrets` allows their Secrets by parameter.
- **Admission policy** owns the Gatekeeper engine and the promotion of a
  constraint from audit to deny ([Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md)). This domain owns the
  `KoreSecrets` template, its constraint and its suite.
- **Local environment** owns `kore local up` and the `secrets` command's
  module (`cli/commands-local.ts`), and `infra/environments/local/**`, which
  holds the local SOPS documents. This domain owns what `kore secrets sync`
  does.
- **Factory delivery loop** owns the repository's secret scan in CI ([A pull request's secret scan reads only the commits it adds](../factory/decisions/0197-a-pull-request-secret-scan-reads-only-the-commits-it-adds.md)) and the harness guards that block a secret path or a plaintext SOPS
  file (`hook/guard-secrets*`), which enforce this domain's rule for agents.
- **The platform owner** holds `.sops.yaml`, which names every environment's
  age recipients. This domain reads it (`preflight-sops*`) and needs it to add
  an environment's recipients.
- **A suborg is a safe sandbox** proves the per-suborg store, the seal and the
  role split live (#1559, #1603) and asks this domain for the store.
- **Rebuild the box** restores OpenBao from a snapshot with the seal key from
  the recovery kit ([The box is rebuilt from git, GHCR and backups under a recovery hold](../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)).

## Invariants

- **No plaintext on disk or in git.** The store encrypts secrets at rest. Only a
  key that a recorded exception names can exist outside the store. The
  principle page lists the recorded exceptions:
  [Secrets live only in the secrets store](../../principles/platform/secrets-live-in-the-store.md)
  ([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#decision)).
- **Plaintext moves only through stdin.** No plaintext passes through a file,
  an argument or a Helm value. `sops` writes a decrypted document to stdout
  and `kubectl` reads it from stdin, and the vps seal key is placed through
  stdin too
  ([The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md#decision);
  [Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#decision)).
- **No value in Helm values, output or errors.** A plaintext value is never
  passed as a Helm value or printed, and rendered output, dry runs and errors
  are redacted
  ([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#consequences)).
- **Applications know only the store's name.** A workload sees a Secret
  reference, so a change of backend changes no application
  ([Platform principles](../../principles/platform/README.md), Applications use
  open standards;
  [Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#consequences)).
- **One owner for the token source.** The cluster's source is the truth; a
  checkout never overwrites it
  ([Platform principles](../../principles/platform/README.md), One owner per resource;
  [One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)).
- **Rotation is explicit.** `--rotate` without `--yes` fails before running
  anything ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)).
- **Rotation reads metadata, never values.** The rotation marker and the
  refresh wait read annotations and status only
  ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)).
- **Pods roll onto a current Secret, or the run fails and names why.** A
  Secret that does not refresh within the bound fails the run with its
  `ExternalSecret`'s condition, never a bare timeout
  ([Platform principles](../../principles/platform/README.md), It just works; [One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)).
- **Every mutation names its environment.** `kore secrets` runs against the
  environment's configured context, never the current one.
- **The guard starts in audit.** `KoreSecrets` ships `dryrun` and reaches
  `deny` only through the promotion procedure
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md#decision)).
- **Upstream tools do the work.** `sops`, `kubectl` and External Secrets
  Operator decrypt, apply and materialise, through the one injectable runner;
  kore streams between them.
- **Pinned.** External Secrets and OpenBao run at exact chart versions and
  images by digest ([Platform principles](../../principles/platform/README.md), Pin everything;
  Deploy often from one trusted release).
- **Dark until proven.** OpenBao, its seal and the per-suborg store ship behind
  `openbao` and `suborg-secret-store`, off in every overlay; each turns on only
  through `harness flag activate` after a recorded live-run outcome
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. The
context map gives this domain no code line, so they start from the files whose
headers cite this domain's ADRs.

- `tools/kore/src/security/`: `kore secrets sync` and its token source
  (`secrets*`), the code domain's public surface (`index*`) and its shared
  fakes (`security-support.ts`). The other modules in the same code domain
  belong to Signals and alerts (`smtp-secret*`), Data protection and recovery
  (`backup-credentials*`) and Names and certificates (`cloudflare-token*`,
  `trust*`, `local-ca-trust*`), so the ownership check reports `security` as a
  straddle.
- `tools/kore/src/platform/`: the OpenBao readiness check
  (`readiness-openbao*`), the vps SOPS recipient preflight (`preflight-sops*`),
  the external-dns rotation marker (`external-dns-token*`) and the token
  version spec (`reconcile-token-version.spec.ts`).
- `tools/kore/src/cli/commands-secrets*`: the `secrets` command's spec. The
  command itself sits in `commands-local.ts`, Local environment's module.
- The OpenTofu stack `infra/tofu/stacks/openbao-vault/`, the pinned vault
  config that owns OpenBao's `secret/` mount, the `kore-suborgs/` KV mount
  ([Suborg secrets live in their own KV mount kore-suborgs, and the live proof reads <name>/proof in it](decisions/0390-suborg-secrets-live-in-their-own-kv-mount-kore-suborgs-and-the-live-proof-reads-name-proof-in-it.md)), its Kubernetes auth method and
  the `kore-suborgs` role and policy ([The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md)), and its diagnostics spec.
- The External Secrets and OpenBao values in every overlay and mirror, and
  the vps secrets README.
- The `KoreSecrets` template, constraint, suite and its `sec-*` test objects.
- The integration specs for each of these, and
  `tools/*/integration/contracts/secrets/**`, the contract tests this domain
  writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: `.sops.yaml` (the platform owner's);
  `infra/environments/local/secrets/**` (inside Local environment's
  `infra/environments/local/**`); `platform-config/templates/secret-store.yaml`
  (inside Operator portal and GitOps' `platform-config/**`);
  `platform-apis/templates/secret-store-rbac.yaml` (Suborg tenancy's
  compositions); `config/organization-records-secret-store.spec.ts`, the
  suborg name cap's spec, which sits with Suborg tenancy's organization
  records; `infra/hosts/vps/roles/openbao/**` (Host and node's host
  roles); `config/sops-recipients*`, whose header cites Data protection and
  recovery's [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md); `platform/fingerprint-runtime.spec.ts`, which tests the
  catalog engine's fingerprint; `docs/operations/trust-and-rotation.md`,
  which several domains share; and the test objects named for secrets in other
  suites (`rbac-*secret*` in the `KoreRBAC` suite,
  `cs-exempt-external-secrets.yaml` in the container security suite).

## Capability requests

Secrets asks:

- **Host and node:** the `openbao` role's seal key placement and its checks
  ([The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)), built in #1591.

Filed while drafting this charter:

- The decision of [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md),
  [The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)
  and [a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md)
  is accepted, so the vps secrets capabilities are decided.
- A plaintext scan of the application repository as a deterministic eval
  ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)),
  no longer blocked by that decision.

Requests filed against this domain come from Suborg tenancy (the per-suborg
store, [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md); built behind `suborg-secret-store` in #1555, switched to
OpenBao by #1595), Data protection and recovery (#2569), Database change
safety (#1605), Names and certificates (#1998) and A suborg is a safe
sandbox.

## Open questions

- **Does Admission policy carve out `KoreSecrets`?** The context map's
  Admission policy code line names `infra/policies/gatekeeper/**`, and this
  charter claims the `KoreSecrets` template, constraint, suite and `sec-*`
  objects inside it, as Mesh and network security and Name serving claim
  their own constraints. The context map says each domain owns its own
  constraints and policy owns the engine. This charter asks the map for the
  carve-out on #2573, and the Admission policy charter's globs leave these
  files out; the two lanes settle it, and it asks no owner decision.

- **Who owns the suborg store's specs?**
  `integration/platform/suborg-secret-store-render.spec.ts` and
  `integration/config/suborg-secret-store-flag.spec.ts` test the store this
  domain answers for ([a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md)), rendered by Suborg tenancy's Organization
  composition. This charter claims them, since the store's contract is what
  they assert. The Suborg tenancy lane may claim them with its composition
  instead; the two lanes settle it, and it asks no owner decision.

- **Who claims the local SOPS documents?** `infra/environments/local/secrets/`
  holds this domain's documents inside Local environment's folder. This
  charter leaves them unclaimed. The Local environment lane may carve them
  out, or keep them; the two lanes settle it, and it asks no owner decision.
- **Does Secrets take `.sops.yaml`?** The context map names it as the example
  of a platform file a charter may ask for. The pull request that adds this
  charter asks for it, for the context map follow-ups (#2573). Once both have
  merged it is a change of resource owner, so from then on it goes to the
  owner.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml).
Each is listed by its title, with its status:

- [Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md) (`accepted`).
- [One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md) (`accepted`).
- [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) (`accepted`).
- [The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) (`accepted`).
- [a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md) (`accepted`).
- [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) (`accepted`).
- [The migration DDL credential is issued on demand by OpenBao's database engine, behind dynamic-ddl-credential](decisions/0218-the-migration-ddl-credential-is-issued-on-demand-by-openbao-s-database-engine-behind-dynamic-ddl-credential.md) (`proposed`). Its three open choices, the root credential's holder, its rotation and the owner of the engine's configuration, are the owner's and are not decided here.
- [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md) (`accepted`).
- [The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md) (`accepted`).
- [The spike token file of kore-agent-runner is a recorded exception to secrets living only in the store, ending with the spike](decisions/0324-the-spike-token-file-of-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-with-the-spike.md) (`accepted`).
- [The age key on kore-agent-runner is a recorded exception to secrets living only in the store, ending when the identity store moves into the secrets store](decisions/0354-the-age-key-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-when-the-identity-store-moves-into-the-secrets-store.md) (`accepted`).
