---
status: active
summary: The capabilities Secrets offers, each with its status written by harness capability status from its evidence; encrypted delivery through External Secrets, the local SOPS source, the plaintext audit, the one-owner token source and rotation that rolls its consumers are decided, and the vps OpenBao capabilities wait on #2588's decision on ADRs 0167, 0168 and 0183.
last-verified: 2026-11-29
capabilities:
  [
    {
      id: external-secrets-delivery,
      title: Application charts reference the platform-secrets store through an ExternalSecret and never hold a value,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: ADR 0009 (2026-09-12) decided it before ADR 0077 (2026-11-11) put cluster-facing changes behind flags; the store name is a contract every environment renders",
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
      flag-reason: "Older than flags: ADR 0009 (2026-09-12) decided it before ADR 0077 (2026-11-11); it runs only in a local k3d environment, from kore secrets sync and kore local up",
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
      flag-reason: "Older than flags: ADR 0017 (2026-11-08) decided it before ADR 0077 (2026-11-11); the constraint is dryrun, so it reports and admits everything",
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
      flag-reason: "Older than flags: ADR 0075 (2026-11-09) decided it before ADR 0077 (2026-11-11); it only stops kore secrets sync from overwriting an existing source",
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
      flag-reason: "Older than flags: ADR 0075 (2026-11-09) decided it before ADR 0077 (2026-11-11); a source without a rotation marker adds nothing to a release",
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
  ]
---

# Secrets capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

The six below are decided by accepted ADRs. The vps OpenBao capabilities rest
on ADRs 0167, 0168 and 0183, which are `proposed`, so they are listed under
[Not yet a capability](#not-yet-a-capability) until #2588 decides them.

## external-secrets-delivery

An application's resource chart creates an `ExternalSecret` that names the
platform store, `platform-secrets`, a ClusterSecretStore the `platform-config`
chart renders. External Secrets Operator materialises an application-scoped
Kubernetes Secret, and the workload reads it through a `secretKeyRef`. The
workload sees only a Secret reference, so it does not change when the store's
backend does. No value passes through a Helm value, a rendered manifest, an
error or the output.

- **Decided by**
  [ADR 0009](../../decisions/0009-encrypted-secrets-through-external-secrets.md#decision)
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
  [ADR 0009](../../decisions/0009-encrypted-secrets-through-external-secrets.md#decision)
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
  [ADR 0017](../../decisions/0017-gatekeeper-policy-families-audit-first.md#decision)
  (accepted, Admission policy's), which adds `KoreSecrets`, and
  [ADR 0009](../../decisions/0009-encrypted-secrets-through-external-secrets.md#decision),
  the rule it audits.
- **Flag:** none. It is older than flags, and it only reports.
- **Products:** Secrets itself; Admission policy, whose engine and promotion
  procedure run it; Suborg tenancy, whose namespaces it covers.
- **Items:** none open. Moving it to `deny` follows Admission policy's
  promotion procedure (ADR 0017).
- **Environments:** none activated; it has no flag.

## token-source-one-owner

The reference API token source is created only when it does not exist in the
cluster. An existing source is never overwritten, whatever a checkout's local
state holds, and a checkout with no local token does not generate one.
`kore secrets sync --rotate --yes` is the only way to replace it; `--rotate`
without `--yes` fails before running anything.

- **Decided by**
  [ADR 0075](../../decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)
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
  [ADR 0075](../../decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)
  (accepted).
- **Flag:** none. It is older than flags, and a source with no marker adds
  nothing to a release.
- **Products:** Secrets itself; the Golden-path app kit, whose workload chart
  carries the marker.
- **Items:** none open. Its live run, two checkouts that each bring the
  platform up, is named in ADR 0075's Consequences.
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
  [ADR 0075](../../decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md#decision)
  (accepted), applied to external-dns by the owner's decision on #1998
  (2026-11-28).
- **Flag:** `external-dns`. With it off nothing is applied or read.
- **Products:** Secrets itself; Names and certificates, whose external-dns
  consumes the token; Names serve on vps, which needs the public records
  published.
- **Items:** #1998 (`shape:impl`; PR #2084 merged its first form).
- **Environments:** none activated.

## Not yet a capability

These capabilities rest on
[ADR 0167](../../decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md),
[ADR 0168](../../decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)
and
[ADR 0183](../../decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md),
which are `proposed`. A capability enters the list above only once an accepted
ADR or a closed `shape:decision` item decides it. #2588 asks for that
decision. Once it closes, each entry below is added with its `decided-by`, and
the status command writes its rung. The built work (#1555, #1591, #1592) has
no `shape:impl` label, and the status command counts only `shape:impl` items
toward `built`.

- **`openbao-on-vps`**: OpenBao and its chart at exact versions, one
  standalone replica with Raft storage, the injector and CSI sub-charts off,
  and an audit device enabled in self-initialization. ADR 0167. Flag
  `openbao` (not applicable to local and managed-example). Products: secrets,
  suborg-sandbox, rebuild-the-box. Items: #1592 (built), #1603 (the live
  proof, Suborg sandbox's).
- **`openbao-static-seal`**: OpenBao unseals itself after a restart from a
  32-byte static seal key, a root-only file on the root filesystem. Ansible
  places it through stdin, and every apply checks its mode, owner and location.
  The recovery shares and the key's off-box copy are the owner's. ADR 0168.
  Flag `openbao`. Products: secrets, host-node, rebuild-the-box. Items: #1591
  (built), #1603.
- **`suborg-secret-store`**: one ClusterSecretStore per suborg,
  `suborg-<name>`, limited to the suborg's namespace and reading its own
  source namespace `kore-suborg-<name>`. A suborg name is capped at 51
  characters while the flag is on. ADR 0183. Flag `suborg-secret-store`
  (requires `suborg-tenancy`). Products: secrets, suborgs, suborg-sandbox.
  Items: #1555 (built), #1559 (the live proof, Suborg sandbox's).
- **`openbao-secret-provider`**: a `provider` value on the store switches
  each suborg's store from `kubernetes` to OpenBao behind the same name, with
  a path or role per suborg as #1594 decides. ADR 0167. A new dark flag.
  Products: secrets, suborgs, suborg-sandbox. Items: #1594 (the decision, brief
  #2272, live spec in PR #2128), #1595.
- **`service-secrets`**: a service's spec lists secret names; each service
  reads only `<suborg>/<service>`; `KoreSecrets` flags, in audit, an
  `ExternalSecret` whose remote key is outside its own service; a changed
  value rolls the service. ADR 0167. Flag `suborg-tenancy`. Products: secrets,
  suborgs, golden-path, ship-an-app. Items: #1599.
- **`stdin-secret-entry`**: a `kore` command puts a value into OpenBao from
  stdin only, naming its environment and context, printing nothing, and never
  reads a value back. ADR 0167. Flag: the provider flag of #1595. Products:
  secrets, suborgs. Items: #1601.
- **`dynamic-ddl-credential`**: OpenBao's database engine issues the migration
  credential on demand for minutes, so no long-lived DDL password sits in the
  application namespace. ADR 0167; its own ADR comes first. A new dark flag,
  after the role split has soaked. Products: secrets, database-change. Items:
  #1605.
- **`snapshot-reader-role`**: an OpenBao role bound to the snapshot job's
  ServiceAccount that only reads the Raft snapshot. ADRs 0167 and 0155. Flag
  `openbao-snapshots`. Products: secrets, data-protection, rebuild-the-box.
  Items: #2569.
- **`app-repository-plaintext-scan`**: a deterministic eval of the platform
  workflow that fails a candidate whose application repository holds a secret
  value, plaintext or encrypted. ADR 0167. No flag; it is an eval. Products:
  secrets, app-release, ship-an-app. Items: #2589.
