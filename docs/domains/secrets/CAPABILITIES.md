---
status: active
summary: The capabilities Secrets offers, each with its status written by harness capability status from its evidence; encrypted delivery through External Secrets, the local SOPS source, the plaintext audit, the one-owner token source and rotation that rolls its consumers are decided, and so are the vps OpenBao capabilities that accepted "Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg", "The OpenBao static seal key is a recorded exception to no plaintext on disk" and "a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on" decide (#2588, 2026-11-30); snapshot-reader-role rests on "Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller", accepted on 2026-12-02.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: external-secrets-delivery,
      title: Application charts reference the platform-secrets store through an ExternalSecret and never hold a value,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Deliver secrets through External Secrets from encrypted sources” (2026-09-12) decided it before “Live proof gates activation, not merge” (2026-11-11) put cluster-facing changes behind flags; the store name is a contract every environment renders",
      products: [secrets, golden-path, suborgs],
      items: [],
      decided-by: [9],
      environments: {},
    },
    {
      id: local-sops-source,
      title: "Local secrets kept SOPS-encrypted with age in git and streamed into the protected source namespace through stdin",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Deliver secrets through External Secrets from encrypted sources” (2026-09-12) decided it before “Live proof gates activation, not merge” (2026-11-11); it runs only in a local k3d environment, from kore secrets sync and kore local up",
      products: [secrets, local-environment],
      items: [],
      decided-by: [9],
      environments: {},
    },
    {
      id: plaintext-secret-audit,
      title: "KoreSecrets flags a literal credential-named env value and an Opaque Secret no ExternalSecret owns, in audit",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Gatekeeper policy families ship in audit mode, tested with gator” (2026-11-08) decided it before “Live proof gates activation, not merge” (2026-11-11); the constraint is dryrun, so it reports and admits everything",
      products: [secrets, policy, suborgs],
      items: [],
      decided-by: [17, 9],
      environments: {},
    },
    {
      id: token-source-one-owner,
      title: "The reference API token source is created once, never overwritten by another checkout, and replaced only by an explicit rotation",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “One owner for the token source; rotation rolls consumers” (2026-11-09) decided it before “Live proof gates activation, not merge” (2026-11-11); it only stops kore secrets sync from overwriting an existing source",
      products: [secrets, local-environment, golden-path],
      items: [],
      decided-by: [75],
      environments: {},
    },
    {
      id: rotation-rolls-consumers,
      title: "A rotation marker rolls the consumers of a rotated source, only after their Secret holds the new value",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “One owner for the token source; rotation rolls consumers” (2026-11-09) decided it before “Live proof gates activation, not merge” (2026-11-11); a source without a rotation marker adds nothing to a release",
      products: [secrets, golden-path],
      items: [],
      decided-by: [75],
      environments: {},
    },
    {
      id: dns-token-rotation-rolls-external-dns,
      title: "A changed Cloudflare token document rolls the external-dns pod through its pod-template marker",
      status: decided,
      flag: external-dns,
      products: [secrets, names-certificates, names-on-vps],
      items: [1998],
      decided-by: [75],
      environments: {},
    },
    {
      id: openbao-on-vps,
      title: "OpenBao and its chart at exact versions, one standalone replica with Raft storage, the injector and CSI sub-charts off, and an audit device declared in the server configuration",
      status: decided,
      flag: openbao,
      products: [secrets, suborg-sandbox, rebuild-the-box],
      items: [1592, 1603],
      decided-by: [167],
      environments: {},
    },
    {
      id: openbao-static-seal,
      title: "OpenBao unseals itself after a restart from a 32-byte static seal key, a root-only file on the root filesystem, placed through stdin and checked after every apply",
      status: decided,
      flag: openbao,
      products: [secrets, host-node, rebuild-the-box],
      items: [1591, 1603],
      decided-by: [168],
      environments: {},
    },
    {
      id: openbao-kv-root-key-seal,
      title: "The root key has a cloud copy in Cloudflare KV and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception",
      status: decided,
      flag: openbao,
      products: [secrets, host-node, rebuild-the-box],
      items: [6621],
      decided-by: [299],
      environments: {},
    },
    {
      id: suborg-secret-store,
      title: "Each suborg has one ClusterSecretStore that reads its own source namespace kore-suborg-<name>, with suborg names capped at 51 characters while the flag is on",
      status: decided,
      flag: suborg-secret-store,
      products: [secrets, suborgs, suborg-sandbox],
      items: [1555, 1559],
      decided-by: [183],
      environments: {},
    },
    {
      id: openbao-secret-provider,
      title: "A provider value on the store switches each suborg's store from kubernetes to OpenBao behind the same store name, with the per-suborg role or path as #1594 decides",
      status: decided,
      flag: openbao-secret-provider,
      products: [secrets, suborgs, suborg-sandbox],
      items: [1594, 1595],
      decided-by: [167, 207],
      environments: {},
    },
    {
      id: service-secrets,
      title: "A service's spec lists its secret names, each service reads only its own path under its suborg, and KoreSecrets flags in audit an ExternalSecret that reads another service's path",
      status: decided,
      flag: suborg-tenancy,
      products: [secrets, suborgs, golden-path, ship-an-app],
      items: [1599],
      decided-by: [167],
      environments: {},
    },
    {
      id: stdin-secret-entry,
      title: "A kore command puts a secret value into OpenBao from stdin only, naming its environment and context, printing nothing and never reading a value back",
      status: decided,
      flag: openbao-secret-provider,
      products: [secrets, suborgs],
      items: [1601],
      decided-by: [167],
      environments: {},
    },
    {
      id: dynamic-ddl-credential,
      title: "OpenBao's database engine issues the migration credential on demand, for minutes, so no long-lived DDL password sits in an application namespace",
      status: decided,
      flag: dynamic-ddl-credential,
      products: [secrets, database-change],
      items: [1605],
      decided-by: [167],
      environments: {},
    },
    {
      id: app-repository-plaintext-scan,
      title: "A deterministic eval of the platform workflow fails a candidate whose application repository holds a secret value, plaintext or encrypted",
      status: built,
      flag: app-repository-plaintext-scan,
      products: [secrets, app-release, ship-an-app],
      items: [2589],
      decided-by: [167],
      environments: {},
    },
  ]
---

# Secrets capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

The first six below, and the nine vps OpenBao and secret-store capabilities
after them, are decided by accepted ADRs. Eight of those rest on [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), [The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) and [a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md),
which the owner accepted on [decision: accept ADRs 0167, 0168 and 0183, so the vps secrets capabilities are decided](https://github.com/corekraft/kore/issues/2588) on 2026-11-30. [The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md), decided on 2026-12-17, decides the root key seal, which is decided and not yet built. Their built work is
recorded in each entry, but the status command counts only `shape:impl` items
toward `built`, so each reads `decided` until such an item merges.

## external-secrets-delivery

An application's resource chart creates an `ExternalSecret` that names the
platform store, `platform-secrets`, a ClusterSecretStore the `platform-config`
chart renders. External Secrets Operator materialises an application-scoped
Kubernetes Secret, and the workload reads it through a `secretKeyRef`. The
workload sees only a Secret reference, so it does not change when the store's
backend does. No value passes through a Helm value, a rendered manifest, an
error or the output.

- **Decided by**
  [Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#decision)
  (accepted).
- **Flag:** none. It is older than flags, and every environment renders the
  same store name.
- **Products:** Secrets itself; the Golden-path app kit, whose reference app
  reads its API token this way; Suborg tenancy, whose services reach their
  secrets through the same contract.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## local-sops-source

Local development secrets are committed SOPS-encrypted to the age recipients
`.sops.yaml` names for `infra/environments/local/secrets/`. `kore secrets sync
--environment local`, which `kore local up` runs, creates the protected source
namespace `kore-secret-source`. Then it runs `sops --decrypt` on each
`*.enc.yaml` document and streams the output into `kubectl apply` on stdin, so
no plaintext is written to disk. It refuses an environment that is not a local
k3d environment, and runs against the environment's configured context.

- **Decided by**
  [Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#decision)
  (accepted).
- **Flag:** none. It is older than flags, and it runs only in local.
- **Products:** Secrets itself; Local environment, whose `kore local up` runs
  it.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## plaintext-secret-audit

The `KoreSecrets` Gatekeeper constraint flags a literal value in a
credential-named environment variable and an Opaque Secret that no
`ExternalSecret` owns. Its parameters allow the intended exceptions: the source
namespace, controller-owned Secrets, signing public keys, webhook serving
certificates and the registry's credentials. It is `dryrun`, so it reports
violations and admits everything. Its suite runs offline with `gator verify`.

- **Decided by**
  [Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md#decision)
  (accepted, Admission policy's), which adds `KoreSecrets`, and
  [Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md#decision),
  the rule it audits.
- **Flag:** none. It is older than flags, and it only reports.
- **Products:** Secrets itself; Admission policy, whose engine and promotion
  procedure run it; Suborg tenancy, whose namespaces it covers.
- **Items:** none open. Moving it to `deny` follows Admission policy's
  promotion procedure ([Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md)).
- **Environments:** none activated; it has no flag.

## token-source-one-owner

The reference API token source is created only when it does not exist in the
cluster. An existing source is never overwritten, whatever a checkout's local
state holds, and a checkout with no local token does not generate one.
`kore secrets sync --rotate --yes` is the only way to replace it; `--rotate`
without `--yes` fails before running anything.

- **Decided by**
  [One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)
  (accepted).
- **Flag:** none. It is older than flags, and it only stops an overwrite.
- **Products:** Secrets itself; Local environment, where two checkouts share
  one profile; the Golden-path app kit, whose reference API checks the token.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## rotation-rolls-consumers

Every write of the token source records a random
`platform.kore.dev/rotation-id` and the time in `platform.kore.dev/rotated-at`.
`kore app up` digests the rotation id into the chart value `secretVersion`,
which the workload chart puts in its pod template, so the Deployment rolls.
First it waits, bounded to two minutes, until the app's `ExternalSecret` is
Ready with a refresh after the rotation. It forces a sync when one is needed.
On timeout it fails, naming the condition. The wait reads annotations and
status, never Secret data.

- **Decided by**
  [One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)
  (accepted).
- **Flag:** none. It is older than flags, and a source with no marker adds
  nothing to a release.
- **Products:** Secrets itself; the Golden-path app kit, whose workload chart
  carries the marker.
- **Items:** none open. Its live run, two checkouts that each bring the
  platform up, is named in [One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)'s Consequences.
- **Environments:** none activated; it has no flag.

## dns-token-rotation-rolls-external-dns

When `kore secrets tokens` replaces the external-dns Cloudflare token Secret
because its sops document changed, the next `kore platform up` rolls the
external-dns pod. The Helm apply reads the live Secret's
`platform.kore.dev/document-sha256` annotation, never its data, and passes the
first 16 hex characters as the `platform.kore.dev/secret-version` pod-template
annotation. An unchanged document changes nothing, and a first apply with no
Secret adds no marker. cert-manager's acme-dns01 reads its Secret at challenge
time, so it needs no roll.

- **Decided by**
  [One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)
  (accepted), applied to external-dns by the owner's decision on #1998
  (2026-11-28).
- **Flag:** `external-dns`. With it off nothing is applied or read.
- **Products:** Secrets itself; Names and certificates, whose external-dns
  consumes the token; Names serve on vps, which needs the public records
  published.
- **Items:** #1998 (`shape:impl`; PR #2084 merged its first form).
- **Environments:** none activated.

## openbao-on-vps

OpenBao and its chart at exact versions, one standalone replica with Raft
storage, the injector and CSI sub-charts off, and an audit device declared in
the server configuration. The audit device starts audit-only, and OpenBao has
no self-initialization block.

- **Decided by**
  [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `openbao`. It is not applicable to local and managed-example, which
  keep sops with age.
- **Products:** Secrets itself; Suborg sandbox, which proves the suborgs' secrets
  against it; Rebuild the box, which rebuilds the node.
- **Items:** #1592 (built, but it carries no `shape:impl` label, so the status
  command reads `decided` until one merges); #1603, the live proof, which is
  Suborg sandbox's and is still open.
- **Environments:** none activated.

## openbao-static-seal

OpenBao unseals itself after a restart from a 32-byte static seal key, a
root-only file on the root filesystem. Ansible places it through stdin, and
every apply checks its mode, owner and location. The recovery shares and the
key's off-box copy are the owner's.

- **Decided by**
  [The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `openbao`.
- **Products:** Secrets itself; Host node, which places the key; Rebuild the box.
- **Items:** #1591 (built, with no `shape:impl` label, so it reads `decided`
  for now); #1603, the live proof, still open.
- **Environments:** none activated.

## openbao-kv-root-key-seal

The root key has a cloud copy in Cloudflare KV and a keychain copy, and a
read-only KV token replaces the OpenBao static seal key as the recorded
exception. This capability is decided and not yet built. The boot step that
reads the root key from KV into a memory-only file at host boot is [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621).

- **Decided by**
  [The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md#decision)
  (decided on 2026-12-17).
- **Flag:** `openbao`.
- **Products:** Secrets itself; Host node; Rebuild the box.
- **Items:** [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621), not built yet.
- **Environments:** none activated.

## suborg-secret-store

One ClusterSecretStore per suborg, `suborg-<name>`, limited to the suborg's
namespace, reading its own source namespace `kore-suborg-<name>`. A suborg
name is capped at 51 characters while the flag is on. Until the OpenBao
provider of #1595 lands, the store reads through the `kubernetes` provider.

- **Decided by**
  [a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `suborg-secret-store` (it requires `suborg-tenancy`).
- **Products:** Secrets itself; Suborg tenancy, whose namespaces it reads;
  Suborg sandbox, which proves two suborgs apart.
- **Items:** #1555 (built, with no `shape:impl` label, so it reads `decided`
  for now); #1559, the live proof, which is Suborg sandbox's and still open.
- **Environments:** none activated.

## openbao-secret-provider

A `provider` value on the store switches each suborg's store from `kubernetes`
to OpenBao behind the same name. The pinned OpenTofu `vault` config owns the
`kore-suborgs` role, its templated policy, the `kore-suborgs/` KV mount, the
`secret/` mount and the auth method they sit on, as [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md#decision)
decides. The flag named here, `openbao-secret-provider`, is a new
dark flag that #1595 declares in `infra/catalog/flags.yaml`; it is not in the
catalog yet.

- **Decided by**
  [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md#decision)
  (accepted on #2588, 2026-11-30; its "Open for the owner" section is not
  included), and
  [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md#decision)
  (accepted on #2624, 2026-12-02), which answers that section for the role,
  the policy, the mount and the auth method, and
  [Suborg secrets live in their own KV mount kore-suborgs, and the live proof reads <name>/proof in it](decisions/0390-suborg-secrets-live-in-their-own-kv-mount-kore-suborgs-and-the-live-proof-reads-name-proof-in-it.md#decision),
  which adds the `kore-suborgs/` mount.
- **Flag:** `openbao-secret-provider` (new, not yet declared).
- **Products:** Secrets itself; Suborgs, whose stores switch; Suborg sandbox.
- **Items:** #1594 (the decision, brief #2272, live spec in PR #2128), still
  open; #1595, the provider switch, still open.
- **Environments:** none activated.

## service-secrets

A service's spec lists its secret names, and each service reads only its own
path, `<suborg>/<service>`. `KoreSecrets` flags, in audit, an `ExternalSecret`
whose remote key is outside its own service, and a changed value rolls the
service. A service's siblings share its namespace, so the suborg remains the
trust boundary.

- **Decided by**
  [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `suborg-tenancy`.
- **Products:** Secrets itself; Suborgs; Golden-path app kit; Ship an app.
- **Items:** #1599, still open. Nothing is built yet.
- **Environments:** none activated.

## stdin-secret-entry

A `kore` command puts a value into OpenBao from stdin only, naming its
environment and context, printing nothing, and never reading a value back.
No value passes through a file, an argument or a log.

- **Decided by**
  [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `openbao-secret-provider`, the provider flag of #1595 (new, not yet
  declared).
- **Products:** Secrets itself; Suborgs.
- **Items:** #1601, still open. Nothing is built yet.
- **Environments:** none activated.

## dynamic-ddl-credential

OpenBao's database engine issues the migration credential on demand, for
minutes, so no long-lived DDL password sits in an application namespace. It
comes after the DDL and DML role split has soaked, and [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) says its own
ADR comes first; that ADR is 0218, proposed on 2026-12-05.

- **Decided by**
  [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `dynamic-ddl-credential`, declared false in every overlay by #2725.
- **Products:** Secrets itself; Database change safety, which owns the role
  split it follows.
- **Items:** #1605, still open. Its ADR is 0218, still proposed. The migration
  and the composition are not yet changed. The contract is #3222's, written
  in [the migration DDL credential contract](contracts/migration-ddl-credential.md).
- **Environments:** none activated.

## app-repository-plaintext-scan

A deterministic eval of the platform workflow that fails a candidate whose
application repository holds a secret value, plaintext or encrypted.

- **Decided by**
  [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `app-repository-plaintext-scan`, off. A failing check can fail an
  existing candidate, so the scan runs only with `kore eval --plaintext-scan`;
  app-images passes that flag when `features.app-repository-plaintext-scan` is
  `true` in the vps overlay, read at the platform commit the caller pinned.
- **Products:** Secrets itself; App release; Ship an app.
- **Items:** #2589. Built behind its flag; the workflow hook is built and off in
  every overlay, and its live GitHub run is still owed on #2879.
- **Environments:** none activated.

## Not yet a capability

`snapshot-reader-role` rests on [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)
and on [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md),
accepted on 2026-12-02. A capability enters the list above only once an
accepted ADR or a closed `shape:decision` item decides all of what it rests on;
both ADRs are accepted now, so the status command writes its rung.

- **`snapshot-reader-role`**: an OpenBao role bound to the snapshot job's
  ServiceAccount that only reads the Raft snapshot. [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) and [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md).
  The stack `openbao-vault` makes this role in every run. The flag
  `openbao-snapshots` turns on the snapshot job only; it does not gate the
  role. Products: secrets, data-protection, rebuild-the-box.
  Items: #2569.
- **`secrets-api`**: the secrets API server, which verifies a Keycloak token,
  logs in to OpenBao per suborg with its own identity, and serves the write,
  list and DELETE routes. It rests on the proposed ADR
  [The secrets API verifies a Keycloak token and logs in to OpenBao per suborg with its own identity](decisions/0432-the-secrets-api-verifies-a-keycloak-token-and-logs-in-to-openbao-per-suborg-with-its-own-identity.md).
  It enters the list above once that ADR is accepted. Flag: `secrets-api`, off in
  every overlay. Products: secrets, with requests to the owners of the image and
  the overlay wiring. Items: [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369) and [request(secrets): the secret of an agent client reaches the namespace keycloak from the Secrets API](https://github.com/corekraft/kore/issues/8512).

## First-value gate, before a real record source

The first-value gate does not build layer 3: the check that the SHA-256 of the drill value matches the store of the API. The check must exist before the gate reads a real record source. The ticket below requires it.

Ticket: [The first-value gate of the secrets API reads its facts per environment, from a record of each drill](https://github.com/corekraft/kore/issues/9464)
